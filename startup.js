/* universal-music */
(function installSonicUniversalMusic(globalScope, factory) {
  "use strict";

  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (globalScope) globalScope.SonicUniversalMusic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createSonicUniversalMusic() {
  "use strict";

  const SCHEMA_VERSION = 2;
  const DEFAULT_UNIVERSE = "electronic";
  const EXPERIENCE_LEVELS = ["beginner", "familiar", "expert"];
  const DISCOVERY_TIERS = ["reference", "deep_cut", "discovery"];
  const TIER_WEIGHTS = {
    beginner: { reference: 1.2, deep_cut: 0.4, discovery: 0.1 },
    familiar: { reference: 0.2, deep_cut: 0.8, discovery: 0.6 },
    expert: { reference: -0.7, deep_cut: 0.8, discovery: 1.9 }
  };

  const UNIVERSES = Object.freeze([
    {
      slug: "electronic",
      labels: { pt: "Eletrônica", en: "Electronic", es: "Electrónica" },
      genres: ["electronic", "house", "techno", "trance", "psytrance", "drum_and_bass", "bass_music", "hard_dance"]
    },
    {
      slug: "pop",
      labels: { pt: "Pop", en: "Pop", es: "Pop" },
      genres: ["pop", "contemporary_pop", "art_pop", "indie_pop", "synth_pop", "k_pop", "j_pop"]
    },
    {
      slug: "rock_metal",
      labels: { pt: "Rock e metal", en: "Rock & metal", es: "Rock y metal" },
      genres: ["rock", "indie_rock", "alternative_rock", "classic_rock", "hard_rock", "psychedelic_rock", "grunge", "shoegaze", "new_wave", "punk", "post_punk", "metal", "progressive_metal", "hardcore_punk"]
    },
    {
      slug: "hip_hop_rap",
      labels: { pt: "Hip-hop e rap", en: "Hip-hop & rap", es: "Hip-hop y rap" },
      genres: ["hip_hop", "rap", "boom_bap", "trap_rap", "drill", "grime", "experimental_hip_hop"]
    },
    {
      slug: "rnb_soul_funk",
      labels: { pt: "R&B, soul e funk", en: "R&B, soul & funk", es: "R&B, soul y funk" },
      genres: ["rnb", "soul", "neo_soul", "funk_soul", "p_funk", "disco", "gospel"]
    },
    {
      slug: "brazilian",
      labels: { pt: "Música brasileira", en: "Brazilian music", es: "Música brasileña" },
      genres: ["mpb", "samba", "pagode", "bossa_nova", "forro", "sertanejo", "funk_brasileiro", "trap_brasileiro", "manguebeat"]
    },
    {
      slug: "latin_caribbean",
      labels: { pt: "Latina e caribenha", en: "Latin & Caribbean", es: "Latina y caribeña" },
      genres: ["latin_pop", "reggaeton", "salsa", "cumbia", "bachata", "merengue", "son_cubano"]
    },
    {
      slug: "classical",
      labels: { pt: "Erudita e ópera", en: "Classical & opera", es: "Clásica y ópera" },
      genres: ["classical", "baroque", "classical_period", "romantic_classical", "modern_classical", "contemporary_classical", "opera", "choral", "chamber_music"]
    },
    {
      slug: "jazz_blues",
      labels: { pt: "Jazz e blues", en: "Jazz & blues", es: "Jazz y blues" },
      genres: ["jazz", "blues", "bebop", "cool_jazz", "jazz_fusion", "spiritual_jazz", "free_jazz", "electric_blues"]
    },
    {
      slug: "reggae_dub",
      labels: { pt: "Reggae e dub", en: "Reggae & dub", es: "Reggae y dub" },
      genres: ["reggae", "roots_reggae", "dub", "dancehall", "ska", "rocksteady"]
    },
    {
      slug: "african_global",
      labels: { pt: "Africana e global", en: "African & global", es: "Africana y global" },
      genres: ["afrobeat", "afrobeats", "amapiano", "highlife", "soukous", "gnawa", "rai", "global_bass"]
    },
    {
      slug: "folk_country_traditional",
      labels: { pt: "Folk, country e regional", en: "Folk, country & traditional", es: "Folk, country y tradicional" },
      genres: ["folk", "country", "bluegrass", "americana", "flamenco", "fado", "traditional_music", "singer_songwriter"]
    },
    {
      slug: "ambient_experimental_soundtracks",
      labels: { pt: "Ambient, experimental e trilhas", en: "Ambient, experimental & scores", es: "Ambient, experimental y bandas sonoras" },
      genres: ["ambient", "experimental", "drone", "electroacoustic", "new_age", "soundtrack", "film_score", "game_music"]
    }
  ]);

  const universeBySlug = new Map(UNIVERSES.map((universe) => [universe.slug, universe]));
  const universeByGenre = new Map();
  const universeByAlias = new Map();
  UNIVERSES.forEach((universe) => {
    universeByAlias.set(normalizeKey(universe.slug), universe.slug);
    Object.values(universe.labels).forEach((label) => universeByAlias.set(normalizeKey(label), universe.slug));
    universe.genres.forEach((genre) => universeByGenre.set(genre, universe.slug));
  });

  function normalizeKey(value = "") {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  function normalizeUniverse(value = "", fallback = DEFAULT_UNIVERSE) {
    const key = normalizeKey(value);
    if (universeByAlias.has(key)) return universeByAlias.get(key);
    const safeFallback = normalizeKey(fallback);
    return universeByAlias.get(safeFallback) || DEFAULT_UNIVERSE;
  }

  function isKnownUniverse(value = "") {
    return universeByAlias.has(normalizeKey(value));
  }

  function universeForGenre(genre = "", fallback = DEFAULT_UNIVERSE) {
    const key = normalizeKey(genre);
    return universeByGenre.get(key) || normalizeUniverse(fallback);
  }

  function universeLabel(universe = DEFAULT_UNIVERSE, language = "pt") {
    const item = universeBySlug.get(normalizeUniverse(universe));
    const locale = ["pt", "en", "es"].includes(language) ? language : "pt";
    return item?.labels?.[locale] || item?.labels?.pt || universe;
  }

  function listUniverses(language = "pt") {
    return UNIVERSES.map((universe, index) => ({
      slug: universe.slug,
      label: universeLabel(universe.slug, language),
      labels: { ...universe.labels },
      sortOrder: (index + 1) * 10,
      seedGenres: [...universe.genres]
    }));
  }

  function normalizeWeightMap(value = {}) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const output = {};
    Object.entries(source).forEach(([rawKey, rawWeight]) => {
      const key = normalizeKey(rawKey);
      const weight = Number(rawWeight);
      if (!key || !Number.isFinite(weight) || weight === 0) return;
      output[key] = Math.max(-100, Math.min(100, weight));
    });
    return output;
  }

  function normalizeTasteProfile(value = {}) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const rawUniverses = Array.isArray(source.universes) ? source.universes : [source.primaryUniverse || DEFAULT_UNIVERSE];
    const universes = Array.from(new Set(rawUniverses.map((item) => normalizeUniverse(item)).filter(Boolean))).slice(0, 5);
    const primaryUniverse = normalizeUniverse(source.primaryUniverse || universes[0] || DEFAULT_UNIVERSE);
    if (!universes.includes(primaryUniverse)) universes.unshift(primaryUniverse);
    const experience = EXPERIENCE_LEVELS.includes(source.experience) ? source.experience : "familiar";
    const experienceByUniverse = {};
    Object.entries(source.experienceByUniverse || {}).forEach(([key, level]) => {
      if (isKnownUniverse(key) && EXPERIENCE_LEVELS.includes(level)) experienceByUniverse[normalizeUniverse(key)] = level;
    });
    // Knowing techno does not automatically make someone an expert in opera.
    if (!experienceByUniverse[primaryUniverse]) experienceByUniverse[primaryUniverse] = experience;
    const novelty = source.novelty !== undefined && source.novelty !== null && source.novelty !== ""
      ? Number(source.novelty) : 0.5;
    return {
      schemaVersion: SCHEMA_VERSION,
      primaryUniverse,
      universes: universes.slice(0, 5),
      universeWeights: normalizeWeightMap(source.universeWeights),
      genreWeights: normalizeWeightMap(source.genreWeights),
      artistWeights: normalizeWeightMap(source.artistWeights),
      moodWeights: normalizeWeightMap(source.moodWeights),
      contextWeights: normalizeWeightMap(source.contextWeights),
      experience,
      experienceByUniverse,
      novelty: Math.max(0, Math.min(1, Number.isFinite(novelty) ? novelty : 0.5))
    };
  }

  function canonicalCandidate(value = {}) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const genre = normalizeKey(source.genre || source.style || "");
    const universe = normalizeUniverse(source.universe || universeForGenre(genre));
    const tier = source.discoveryTier || source.metadata?.discovery_tier;
    const confidence = source.confidence !== undefined && source.confidence !== null && source.confidence !== ""
      ? Number(source.confidence) : 0.5;
    return {
      ...source,
      key: normalizeKey(source.key || `${source.artist || ""}_${source.song || source.title || ""}`),
      artistKey: normalizeKey(source.artistKey || source.artist || ""),
      genre,
      universe,
      discoveryTier: DISCOVERY_TIERS.includes(tier) ? tier : "",
      moods: Array.isArray(source.moods) ? source.moods.map(normalizeKey).filter(Boolean) : [],
      contexts: Array.isArray(source.contexts) ? source.contexts.map(normalizeKey).filter(Boolean) : [],
      playable: source.playable !== false && !["candidate", "needs_review", "blocked"].includes(source.status)
        && Boolean(source.previewUrl || source.providerLinks?.length || source.youtubeUrl || source.soundcloudUrl || source.appleMusicUrl),
      confidence: Math.max(0, Math.min(1, Number.isFinite(confidence) ? confidence : 0.5))
    };
  }

  function scoringContext(options = {}) {
    const keySet = (values) => new Set((values instanceof Set || Array.isArray(values) ? Array.from(values) : []).map(normalizeKey));
    return {
      rejected: keySet(options.rejectedKeys), excluded: keySet(options.excludedKeys), knownTracks: keySet(options.knownKeys),
      rejectedArtists: keySet(options.rejectedArtistKeys), knownArtists: keySet(options.knownArtistKeys),
      discoverNewArtists: options.discoverNewArtists === true
    };
  }

  function scoreCanonicalCandidate(item, profile, context) {
    if (!item.key || !item.playable) return Number.NEGATIVE_INFINITY;
    const { rejected, excluded, knownTracks, rejectedArtists, knownArtists } = context;
    if (rejected.has(item.key) || excluded.has(item.key) || knownTracks.has(item.key) || rejectedArtists.has(item.artistKey)) return Number.NEGATIVE_INFINITY;
    if (context.discoverNewArtists && knownArtists.has(item.artistKey)) return Number.NEGATIVE_INFINITY;
    const universeWeight = Number(profile.universeWeights[item.universe] || 0);
    const genreWeight = Number(profile.genreWeights[item.genre] || 0);
    const artistWeight = Number(profile.artistWeights[item.artistKey] || 0);
    const moodScore = item.moods.reduce((sum, mood) => sum + Number(profile.moodWeights[mood] || 0), 0);
    const contextScore = item.contexts.reduce((sum, context) => sum + Number(profile.contextWeights[context] || 0), 0);
    const preferredUniverse = profile.universes.includes(item.universe) ? 2.4 : 0;
    const explorationBoost = profile.novelty * (profile.primaryUniverse === item.universe ? 0.3 : 1.4);
    const experience = profile.experienceByUniverse[item.universe] || "familiar";
    const discoveryBoost = item.discoveryTier ? TIER_WEIGHTS[experience][item.discoveryTier] : 0;
    const familiarityPenalty = knownArtists.has(item.artistKey) ? profile.novelty * 1.5 : 0;
    return preferredUniverse + universeWeight * 1.25 + genreWeight * 1.1 + artistWeight * 1.35 + moodScore * 0.7 + contextScore * 0.55 + explorationBoost + discoveryBoost - familiarityPenalty + item.confidence;
  }

  function candidateScore(candidate, rawProfile = {}, options = {}) {
    return scoreCanonicalCandidate(canonicalCandidate(candidate), normalizeTasteProfile(rawProfile), scoringContext(options));
  }

  function rankCandidates(candidates = [], rawProfile = {}, options = {}) {
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 24));
    const perArtistLimit = Math.max(1, Math.min(5, Number(options.perArtistLimit) || 2));
    const artistCounts = new Map();
    // Compile taste weights and history once, not once for every recording in a large catalog.
    const profile = normalizeTasteProfile(rawProfile);
    const context = scoringContext(options);
    return (Array.isArray(candidates) ? candidates : [])
      .map((value) => {
        const candidate = canonicalCandidate(value);
        return { candidate, score: scoreCanonicalCandidate(candidate, profile, context) };
      })
      .filter((entry) => Number.isFinite(entry.score))
      .sort((a, b) => b.score - a.score || a.candidate.key.localeCompare(b.candidate.key))
      .filter((entry) => {
        const artistKey = entry.candidate.artistKey || entry.candidate.key;
        const count = artistCounts.get(artistKey) || 0;
        if (count >= perArtistLimit) return false;
        artistCounts.set(artistKey, count + 1);
        return true;
      })
      .slice(0, limit);
  }

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    defaultUniverse: DEFAULT_UNIVERSE,
    universes: UNIVERSES,
    normalizeKey,
    isKnownUniverse,
    normalizeUniverse,
    universeForGenre,
    universeLabel,
    listUniverses,
    normalizeTasteProfile,
    canonicalCandidate,
    candidateScore,
    rankCandidates
  });
});

;
/* universal-listening */
(function install(globalScope, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (globalScope) globalScope.SonicUniversalListening = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function factory() {
  "use strict";
  const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  const groups = Object.freeze([
    { slug: "rock", label: "Rock e metal", genres: ["rock", "alternative_rock", "punk", "metal", "progressive_metal", "hardcore_punk"] },
    { slug: "indie", label: "Indie e post-punk", genres: ["indie_rock", "post_punk"] },
    { slug: "rap", label: "Hip-hop e rap", genres: ["hip_hop", "rap", "boom_bap", "experimental_hip_hop", "grime", "drill"] },
    { slug: "trap", label: "Trap", genres: ["trap_rap", "trap_brasileiro"] },
    { slug: "reggae", label: "Reggae, dub e ska", genres: ["reggae", "roots_reggae", "dub", "ska", "rocksteady", "dancehall"] },
    { slug: "reggaeton", label: "Reggaeton", genres: ["reggaeton"] },
    { slug: "forro", label: "Forró", genres: ["forro"] },
    { slug: "samba", label: "Samba", genres: ["samba"] },
    { slug: "classical", label: "Música clássica", universe: "classical" },
    { slug: "pop", label: "Pop", universe: "pop" },
    { slug: "soul", label: "R&B, soul e funk", universe: "rnb_soul_funk" },
    { slug: "jazz", label: "Jazz e blues", universe: "jazz_blues" },
    { slug: "brazilian", label: "Música brasileira", universe: "brazilian" },
    { slug: "latin", label: "Latina e caribenha", universe: "latin_caribbean" },
    { slug: "global", label: "Africana e global", universe: "african_global" },
    { slug: "folk", label: "Folk, country e tradições", universe: "folk_country_traditional" },
    { slug: "ambient", label: "Ambient e trilhas", universe: "ambient_experimental_soundtracks" }
  ]);
  function videoId(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== "https:" || u.hostname !== "www.youtube.com" || u.username || u.password || u.port || u.pathname !== "/watch") return "";
      const id = u.searchParams.get("v");
      return /^[a-zA-Z0-9_-]{11}$/.test(id || "") ? id : "";
    } catch { return ""; }
  }
  function channelUrl(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== "https:" || u.hostname !== "www.youtube.com" || u.username || u.password || u.port) return "";
      return /^\/(channel\/UC[a-zA-Z0-9_-]{22}|@[^/?#]+)\/?$/.test(u.pathname) ? u.href : "";
    } catch { return ""; }
  }
  function fresh(value, now = Date.now()) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && timestamp <= now + 5 * 60 * 1000 && now - timestamp < MAX_AGE_MS;
  }
  function groupForTrack(track = {}) {
    if (!track || typeof track !== "object" || Array.isArray(track)) return "";
    return groups.find(g => g.universe ? track.universe === g.universe : g.genres.includes(track.genre))?.slug || "";
  }
  function previewEligible(track = {}, now = Date.now()) {
    if (!track || typeof track !== "object" || Array.isArray(track)) return false;
    const e = track.evidence || {};
    const link = Array.isArray(track.providerLinks) ? track.providerLinks.find(l => l?.provider === "youtube" && l.linkType === "embed") : null;
    return Boolean(track.key && track.artist && track.song && groupForTrack(track) === track.group && link
      && videoId(link.url) === e.videoId && link.externalId === e.videoId && track.key === `youtube:${e.videoId}`
      && videoId(e.url) === e.videoId && channelUrl(e.channelUrl) && e.channelName
      && link.capabilities?.includes("embed_playback") && e.identityMatch === true
      && e.officialChannelMatch === true && e.oembedChecked === true
      && (e.embeddableSearch === true && e.source === "sonic_youtube_data_api_and_youtube_oembed"
        || e.curatedSourceChecked === true && e.source === "curated_official_youtube_oembed" && /^https:\/\//.test(e.editorialSourceUrl || ""))
      && fresh(e.checkedAt, now));
  }
  function playbackResult(track = {}, now = Date.now()) {
    if (!track || typeof track !== "object" || Array.isArray(track)) return "unconfirmed";
    // Ranker normalizes the candidate key; provider/evidence identity remains intact.
    if (!previewEligible({ ...track, key: `youtube:${track.evidence?.videoId || ""}` }, now)) return "unconfirmed";
    const check = track.playbackCheck;
    if (!check || check.url !== track.evidence.url || !fresh(check.checkedAt, now)) return "unconfirmed";
    return ["played", "blocked"].includes(check.result) ? check.result : "unconfirmed";
  }
  function coverage(tracks = [], group, now = Date.now()) {
    const eligible = tracks.filter(t => t.group === group && previewEligible(t, now));
    const artists = new Set(eligible.map(t => t.artistKey || t.artist)).size;
    const tiers = new Set(eligible.map(t => t.discoveryTier));
    const played = eligible.filter(t => playbackResult(t, now) === "played");
    const expiredPlayableTracks = tracks.filter(t => {
      if (t?.group !== group) return false;
      const evidenceAt = Date.parse(t.evidence?.checkedAt), playbackAt = Date.parse(t.playbackCheck?.checkedAt);
      const verifiedAt = Math.max(evidenceAt, playbackAt);
      return Number.isFinite(verifiedAt) && verifiedAt <= now && now - Math.min(evidenceAt, playbackAt) >= MAX_AGE_MS
        && previewEligible(t, verifiedAt) && playbackResult(t, verifiedAt) === "played";
    }).length;
    return { tracks: eligible.length, artists, testedPlayableTracks: played.length,
      expiredPlayableTracks,
      testedPlayableRecordings: new Set(played.map(t => t.referenceKey || t.key)).size,
      testedPlayableArtists: new Set(played.map(t => t.artistKey || t.artist)).size,
      previewReady: eligible.length >= 3 && artists >= 3 && tiers.size >= 2 };
  }
  return { groups, videoId, channelUrl, fresh, groupForTrack, previewEligible, playbackResult, coverage };
});

;
/* universal-discovery */
(function install(scope, factory) {
  const music = typeof module !== "undefined" && module.exports ? require("./universal-music.js") : scope.SonicUniversalMusic;
  const listening = typeof module !== "undefined" && module.exports ? require("./universal-listening.js") : scope.SonicUniversalListening;
  const api = factory(music, listening);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (scope) scope.SonicUniversalDiscovery = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function factory(music, listening) {
  "use strict";
  const key = value => music.normalizeKey(value);
  const recordingKey = track => String(track.referenceKey || `${key(track.artistKey || track.artist)}:${key(track.song)}`);
  const groupExists = group => listening.groups.some(g => g.slug === group);
  const REPEAT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
  // Editorial tiers are hints, not proof that an artist is unknown to a person.
  // References remain entry points; exploration becomes dominant with experience.
  const CADENCE = {
    beginner: ["reference", "affinity", "expansion", "reference", "surprise", "affinity"],
    familiar: ["affinity", "expansion", "surprise", "reference", "expansion", "surprise"],
    expert: ["affinity", "expansion", "surprise", "expansion", "surprise", "reference"]
  };
  function normalizeState(value = {}) {
    const source = value && typeof value === "object" ? value : {};
    const experiences = {};
    for (const [group, experience] of Object.entries(source.experienceByGroup || {})) {
      if (groupExists(group) && ["beginner", "familiar", "expert"].includes(experience)) experiences[group] = experience;
    }
    const history = Array.isArray(source.history) ? source.history.filter(h => h && ["like", "pass", "known", "block"].includes(h.action)
      && h.key && h.artistKey && groupExists(h.group)) : [];
    const deliveries = Array.isArray(source.deliveries) ? source.deliveries.filter(d => d && d.key && d.artistKey
      && d.referenceKey && groupExists(d.group) && Number.isFinite(Date.parse(d.deliveredAt))).slice(-500) : [];
    const deliveryCounts = {};
    for (const group of listening.groups) {
      const count = source.deliveryCounts?.[group.slug];
      deliveryCounts[group.slug] = Number.isSafeInteger(count) && count >= 0 ? count
        : deliveries.filter(d => d.group === group.slug).length;
    }
    return { version: 2, group: groupExists(source.group) ? source.group : "rock",
      experienceByGroup: experiences, history: history.slice(-500), deliveries, deliveryCounts };
  }
  function react(state, track, action, now = new Date().toISOString()) {
    const safe = normalizeState(state), timestamp = Date.parse(now);
    if (!Number.isFinite(timestamp) || !["like", "pass", "known", "block"].includes(action)
      || !listening.previewEligible(track, timestamp) || listening.playbackResult(track, timestamp) !== "played") return safe;
    const entry = { key: track.key, artistKey: key(track.artistKey || track.artist), artist: track.artist,
      referenceKey: recordingKey(track), song: track.song, group: track.group, universe: track.universe, genre: track.genre,
      url: track.evidence.url, action, reactedAt: now };
    // Reactions are editable, not accumulated counters for repeat clicks.
    safe.history = [...safe.history.filter(h => h.key !== entry.key && recordingKey(h) !== entry.referenceKey), entry].slice(-500);
    return safe;
  }
  function recordDelivery(state, track, now = new Date().toISOString(), lane = "") {
    const safe = normalizeState(state), timestamp = Date.parse(now);
    if (!Number.isFinite(timestamp) || track?.group !== safe.group || !listening.previewEligible(track, timestamp)
      || listening.playbackResult(track, timestamp) !== "played") return safe;
    const referenceKey = recordingKey(track);
    if (safe.deliveries.some(d => (d.referenceKey === referenceKey || d.key === track.key) && recent(d.deliveredAt, timestamp))) return safe;
    safe.deliveries = [...safe.deliveries, { key: track.key, referenceKey, artistKey: key(track.artistKey || track.artist),
      group: track.group, genre: track.genre, lane: Object.values(CADENCE).flat().includes(lane) ? lane : "",
      deliveredAt: now }].slice(-500);
    safe.deliveryCounts[track.group] = Math.min(Number.MAX_SAFE_INTEGER, safe.deliveryCounts[track.group] + 1);
    return safe;
  }
  function recent(value, now) {
    const age = now - Date.parse(value);
    return age >= -5 * 60 * 1000 && age < REPEAT_COOLDOWN_MS;
  }
  function ranked(tracks, rawState, { now = Date.now(), limit = 24, includeExplicit = true } = {}) {
    const state = normalizeState(rawState);
    const seenRecordings = new Set();
    const history = state.history, experience = state.experienceByGroup[state.group] || "beginner";
    const intendedLane = CADENCE[experience][state.deliveryCounts[state.group] % CADENCE[experience].length];
    const recentDeliveries = state.deliveries.filter(d => d.group === state.group && recent(d.deliveredAt, now));
    const deliveredVideos = new Set(recentDeliveries.map(d => d.key));
    const byKey = new Map(tracks.map(track => [track.key, track]));
    const excludedRecordings = new Set(history.filter(h => ["like", "pass", "known"].includes(h.action)).map(h => {
      const original = byKey.get(h.key);
      return original ? recordingKey(original) : recordingKey(h);
    }));
    for (const delivery of recentDeliveries) excludedRecordings.add(delivery.referenceKey);
    const blockedArtists = new Set(history.filter(h => h.action === "block").map(h => key(h.artistKey)));
    const knownArtists = new Set(history.filter(h => ["like", "known"].includes(h.action)).map(h => key(h.artistKey)));
    const eligible = tracks.filter(t => t.group === state.group && !blockedArtists.has(key(t.artistKey || t.artist)) && listening.previewEligible(t, now)
      && listening.playbackResult(t, now) === "played" && (includeExplicit || !t.explicit));
    const distinct = eligible.filter(t => {
      const id = recordingKey(t);
      if (seenRecordings.has(id) || excludedRecordings.has(id) || deliveredVideos.has(t.key)) return false;
      seenRecordings.add(id); return true;
    });
    // Affinity is transferred to new artists through style, not by repeatedly
    // returning the artist who received the like. A single pass is not a ban.
    const genreWeights = {};
    for (const item of history.filter(h => h.group === state.group)) {
      if (item.action === "like") {
        genreWeights[item.genre] = Math.min(1, (genreWeights[item.genre] || 0) + .35);
      }
    }
    const references = distinct.filter(t => t.discoveryTier === "reference");
    const exploration = distinct.filter(t => ["deep_cut", "discovery"].includes(t.discoveryTier)
      && !knownArtists.has(key(t.artistKey || t.artist)));
    let lane = intendedLane, pool;
    if (intendedLane === "reference") {
      pool = references.length ? references : exploration;
      if (!references.length) lane = "affinity";
    } else {
      pool = exploration;
      // Never advertise a famous-only fallback as less-obvious discovery.
      if (!pool.length && experience !== "expert") { pool = references; lane = "reference"; }
    }
    const newestArtists = new Set(recentDeliveries.slice(-3).map(d => key(d.artistKey)));
    const rotated = pool.filter(t => !newestArtists.has(key(t.artistKey || t.artist)));
    if (rotated.length) pool = rotated;
    const previousGenre = recentDeliveries.at(-1)?.genre;
    const shared = music.rankCandidates(pool.map(t => ({ ...t, status: "tested_preview", playable: true })),
      { primaryUniverse: eligible[0]?.universe, universes: [...new Set(eligible.map(t => t.universe))], experience,
        experienceByUniverse: Object.fromEntries(eligible.map(t => [t.universe, experience])),
        genreWeights: lane === "affinity" ? genreWeights : {},
        novelty: experience === "expert" ? .9 : experience === "familiar" ? .55 : .2 },
      { limit: 100, perArtistLimit: 1,
        excludedKeys: history.filter(h => ["like", "pass"].includes(h.action)).map(h => h.key),
        knownKeys: history.filter(h => h.action === "known").map(h => h.key),
        rejectedArtistKeys: history.filter(h => h.action === "block").map(h => h.artistKey),
        knownArtistKeys: [...knownArtists], discoverNewArtists: lane !== "reference" });
    const result = shared.map(r => {
      const candidate = pool.find(t => t.evidence.videoId === r.candidate.evidence.videoId);
      const laneScore = lane === "expansion" ? (candidate.genre !== previousGenre ? .9 : 0)
        : lane === "surprise" ? (candidate.discoveryTier === "discovery" ? .8 : 0) + (1 - (genreWeights[candidate.genre] || 0)) * .6 : 0;
      return { ...r, score: r.score + laneScore, candidate, selectionLane: lane, intendedLane,
        feedbackAffinity: lane === "affinity" && Boolean(genreWeights[candidate.genre]) };
    });
    return result.sort((a, b) => b.score - a.score || a.candidate.key.localeCompare(b.candidate.key)).slice(0, Math.max(0, Math.min(100, limit)));
  }
  function catalogCoverage(catalog, tracks, now = Date.now()) {
    return listening.groups.map(g => {
      const references = catalog.filter(t => listening.groupForTrack(t) === g.slug);
      const source = listening.coverage(tracks, g.slug, now);
      return { ...g, ...source, catalogArtists: new Set(references.map(t => t.artistKey)).size,
        catalogTracks: references.length, discoveryReady: source.testedPlayableTracks >= 1,
        launchReady: false };
    }).filter(g => g.catalogArtists > 0);
  }
  function explanation(track, state, language = "pt", selection = {}) {
    const safe = normalizeState(state), experience = safe.experienceByGroup[track.group] || "beginner";
    const tier = track.discoveryTier;
    const copies = {
      pt: { reference: "Uma referência para começar por este estilo.", deep_cut: "Um caminho de aprofundamento na seleção deste estilo.", discovery: "Um nome escolhido para ampliar sua exploração.",
        expert: "Seu perfil pede mais exploração; a disponibilidade de fontes pode limitar a seleção.", affinity: "Uma direção próxima aos estilos que você curtiu, com outro artista.", expansion: "Outro caminho dentro deste estilo, dando espaço a artistas diferentes.", surprise: "Uma escolha de exploração para sair das recomendações habituais." },
      en: { reference: "A reference to start exploring this style.", deep_cut: "A deeper path in this style's selection.", discovery: "An artist selected to broaden your exploration.", expert: "Your profile asks for more exploration; available sources may limit the selection.", affinity: "Close to the styles you liked, with a different artist.", expansion: "Another path within this style, making room for different artists.", surprise: "An exploratory choice beyond habitual recommendations." },
      es: { reference: "Una referencia para empezar a explorar este estilo.", deep_cut: "Una ruta para profundizar en este estilo.", discovery: "Un artista elegido para ampliar tu exploración.", expert: "Tu perfil pide más exploración; las fuentes disponibles pueden limitar la selección.", affinity: "Cerca de los estilos que te gustaron, con otro artista.", expansion: "Otro camino dentro de este estilo, dando espacio a artistas diferentes.", surprise: "Una elección para explorar más allá de las recomendaciones habituales." }
    };
    const copy = copies[language] || copies.pt;
    if (selection.selectionLane === "reference") return copy.reference;
    if (selection.selectionLane === "affinity" && selection.feedbackAffinity) return copy.affinity;
    if (["expansion", "surprise"].includes(selection.selectionLane)) return copy[selection.selectionLane];
    return experience === "expert" && tier === "reference" ? copy.expert : copy[tier] || copy.reference;
  }
  function previewEnabled(location, explicit = false) {
    if (explicit === true) return true;
    return ["localhost", "127.0.0.1", "[::1]"].includes(location?.hostname)
      && new URLSearchParams(location?.search || "").get("universalPreview") === "1";
  }
  return { normalizeState, react, recordDelivery, ranked, recordingKey, catalogCoverage, explanation, previewEnabled };
});

;
/* universal-discovery-ui */
(function installUniversalDiscoveryUi(scope) {
  "use strict";
  function mount(root, { getProfileKey = () => "", getLanguage = () => "pt", beforePlay = () => {} } = {}) {
    if (!root || !scope.SonicUniversalDiscovery.previewEnabled(location, scope.SONIC_MULTI_UNIVERSE_UI_ENABLED === true)) return null;
    const model = scope.SonicUniversalDiscovery, listening = scope.SonicUniversalListening;
    let tracks = [], catalog = [], state = model.normalizeState(), scopeKey = "", current = null, selection = null, player = null, generation = 0, loadEpoch = 0, ytReady = null, nativeBusy = false, loadState = "idle";
    const availabilityCopies = {
      pt: { expired: "As verificações de reprodução deste estilo venceram. Busque uma seleção atualizada para voltar a ouvir. As referências de catálogo continuam disponíveis abaixo.", refresh: "Buscar seleção atualizada" },
      en: { expired: "Playback checks for this style have expired. Check for an updated selection to listen again. Catalog references are still available below.", refresh: "Check for an updated selection" },
      es: { expired: "Las verificaciones de reproducción de este estilo caducaron. Busca una selección actualizada para volver a escuchar. Las referencias del catálogo siguen disponibles abajo.", refresh: "Buscar selección actualizada" }
    };
    const groupLabels = {
      en: { rock: "Rock and metal", indie: "Indie and post-punk", rap: "Hip-hop and rap", trap: "Trap", reggae: "Reggae, dub and ska", reggaeton: "Reggaeton", forro: "Forró", samba: "Samba", classical: "Classical music", pop: "Pop", soul: "R&B, soul and funk", jazz: "Jazz and blues", brazilian: "Brazilian music", latin: "Latin and Caribbean", global: "African and global", folk: "Folk, country and traditions", ambient: "Ambient and soundtracks" },
      es: { rock: "Rock y metal", indie: "Indie y post-punk", rap: "Hip-hop y rap", trap: "Trap", reggae: "Reggae, dub y ska", reggaeton: "Reggaeton", forro: "Forró", samba: "Samba", classical: "Música clásica", pop: "Pop", soul: "R&B, soul y funk", jazz: "Jazz y blues", brazilian: "Música brasileña", latin: "Latina y caribeña", global: "Africana y global", folk: "Folk, country y tradiciones", ambient: "Ambient y bandas sonoras" }
    };
    const copies = {
      pt: { kicker: "EXPANSÃO EM TESTE", title: "Seu Sonic, outros sons.", intro: "Escolha um estilo. Ouça uma fonte testada e ensine o Sonic com suas reações.", style: "O que você quer explorar?", experience: "Quanto você conhece este estilo?", beginner: "Estou começando", familiar: "Já conheço e quero explorar", expert: "Quero nomes menos óbvios", play: "Ouvir no player", next: "Outra recomendação", like: "Curti", pass: "Não combinou", known: "Já conhecia", block: "Ocultar artista", close: "Fechar player", history: "Minhas reações nesta prévia", catalog: "Artistas e repertório em revisão", empty: "As fontes testadas desta seleção acabaram ou estão em revisão. Não vamos trocar seu estilo nem repetir descartes.", loading: "Conferindo catálogo e fontes…", retry: "Tentar novamente", error: "Não foi possível carregar a seleção. Confira sua conexão e tente novamente.", scope: "Reações desta prévia ficam neste navegador e perfil. Ainda não entram no Radar, Premium ou histórico público.", source: "Fonte", opening: "Preparando o player…", ready: "Player pronto. Toque em reproduzir se necessário.", playing: "Reproduzindo no YouTube.", paused: "Reprodução pausada.", ended: "Música concluída.", native: "Player do iPhone aberto; use os controles dele para ouvir e fechar.", playbackError: "Esta fonte não reproduziu aqui. Tente outra recomendação ou abra no YouTube.", external: "Abrir no YouTube", apple: "Abrir referência no Apple Music", clear: "Recomeçar a seleção de teste", evidence: "Reproduziu no teste de navegador; iPhone e disponibilidade regional ainda precisam de validação.", reviewed: "referências de catálogo", tested: "fontes reproduzidas no navegador", artist: "artistas", explicit: "Conteúdo explícito", composer: "Compositor", saved: "Reação salva nesta prévia.", clearDone: "Reações desta seleção de teste limpas." },
      en: { kicker: "EXPANSION PREVIEW", title: "Your Sonic, other sounds.", intro: "Choose a style. Hear a tested source and teach Sonic with your reactions.", style: "What would you like to explore?", experience: "How well do you know this style?", beginner: "I'm just starting", familiar: "I know it and want to explore", expert: "I want less obvious artists", play: "Open player", next: "Another recommendation", like: "Like", pass: "Not for me", known: "Already knew it", block: "Hide artist", close: "Close player", history: "My preview reactions", catalog: "Artists and repertoire under review", empty: "Tested sources are exhausted or under review. We won't switch your style or repeat rejected tracks.", loading: "Checking catalog and sources…", retry: "Try again", error: "Could not load this selection. Check your connection and retry.", scope: "Preview reactions stay in this browser and profile. They do not enter Radar, Premium or public history yet.", source: "Source", opening: "Preparing player…", ready: "Player ready. Tap play if needed.", playing: "Playing on YouTube.", paused: "Playback paused.", ended: "Track finished.", native: "iPhone player opened; use its controls to listen and close.", playbackError: "This source could not play here. Try another recommendation or open YouTube.", external: "Open YouTube", apple: "Open reference on Apple Music", clear: "Restart preview selection", evidence: "Played in browser testing; iPhone and regional availability still need validation.", reviewed: "catalog references", tested: "sources played in browser", artist: "artists", explicit: "Explicit content", composer: "Composer", saved: "Reaction saved in this preview.", clearDone: "Preview reactions for this selection cleared." },
      es: { kicker: "EXPANSIÓN EN PRUEBA", title: "Tu Sonic, otros sonidos.", intro: "Elige un estilo. Escucha una fuente probada y enseña al Sonic con tus reacciones.", style: "¿Qué quieres explorar?", experience: "¿Cuánto conoces este estilo?", beginner: "Estoy empezando", familiar: "Ya conozco y quiero explorar", expert: "Quiero artistas menos obvios", play: "Abrir reproductor", next: "Otra recomendación", like: "Me gustó", pass: "No es para mí", known: "Ya conocía", block: "Ocultar artista", close: "Cerrar reproductor", history: "Mis reacciones en esta prueba", catalog: "Artistas y repertorio en revisión", empty: "Las fuentes probadas se agotaron o están en revisión. No cambiaremos tu estilo ni repetiremos descartes.", loading: "Revisando catálogo y fuentes…", retry: "Reintentar", error: "No se pudo cargar la selección. Revisa tu conexión e inténtalo de nuevo.", scope: "Las reacciones quedan en este navegador y perfil. Aún no entran en Radar, Premium ni historial público.", source: "Fuente", opening: "Preparando reproductor…", ready: "Reproductor listo. Toca reproducir si es necesario.", playing: "Reproduciendo en YouTube.", paused: "Reproducción pausada.", ended: "Canción terminada.", native: "Reproductor del iPhone abierto; utiliza sus controles para escuchar y cerrar.", playbackError: "Esta fuente no pudo reproducirse aquí. Prueba otra recomendación o abre YouTube.", external: "Abrir YouTube", apple: "Abrir referencia en Apple Music", clear: "Reiniciar selección de prueba", evidence: "Reprodujo en pruebas del navegador; falta validar iPhone y disponibilidad regional.", reviewed: "referencias del catálogo", tested: "fuentes reproducidas en navegador", artist: "artistas", explicit: "Contenido explícito", composer: "Compositor", saved: "Reacción guardada en esta prueba.", clearDone: "Reacciones de esta selección de prueba borradas." }
    };
    const copy = () => ({ ...(copies[getLanguage()] || copies.pt), ...(availabilityCopies[getLanguage()] || availabilityCopies.pt) });
    const node = (tag, text = "", className = "") => { const n = document.createElement(tag); n.textContent = text; n.className = className; return n; };
    const button = (text, action, className = "") => { const b = node("button", text, className); b.type = "button"; b.addEventListener("click", action); return b; };
    const link = (text, href) => { const a = node("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
    const title = node("h3", "", "universal-title"), intro = node("p"), kicker = node("p", "", "section-kicker");
    title.tabIndex = -1;
    const styles = node("select"), experience = node("select"); styles.id = "universalGenreSelect"; experience.id = "universalExperienceSelect";
    const controls = node("div", "", "universal-controls"), styleLabel = node("label"), experienceLabel = node("label"); styleLabel.htmlFor = styles.id; experienceLabel.htmlFor = experience.id;
    const field = (label, select) => { const d = node("div"); d.append(label, select); return d; };
    controls.append(field(styleLabel, styles), field(experienceLabel, experience));
    const coverage = node("p", "", "universal-muted"), card = node("article", "", "universal-track-card"), status = node("p"); status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    const playerBox = node("section", "", "universal-player"), host = node("div", "", "universal-player-host"), playerStatus = node("p"), playerTitle = node("h4"); playerStatus.setAttribute("role", "status");
    playerBox.hidden = true; playerTitle.tabIndex = -1;
    const close = button("", () => stop()), provider = link("", "https://www.youtube.com/");
    playerBox.append(playerTitle, close, host, playerStatus, provider);
    const historyBox = node("details"), historySummary = node("summary"), historyList = node("ul"), reset = button("", () => {
      state.history = state.history.filter(h => h.group !== state.group);
      state.deliveries = state.deliveries.filter(d => d.group !== state.group); state.deliveryCounts[state.group] = 0;
      persist(); choose(); status.textContent = copy().clearDone;
    }); historyBox.append(historySummary, historyList, reset);
    const catalogBox = node("details"), catalogSummary = node("summary"), catalogList = node("ul"); catalogBox.append(catalogSummary, catalogList);
    const scopeNote = node("p", "", "universal-muted"), retry = button("", () => load(), "universal-retry"); retry.hidden = true;
    root.replaceChildren(kicker, title, intro, controls, coverage, card, playerBox, status, retry, historyBox, catalogBox, scopeNote);
    root.classList.remove("hidden"); root.hidden = false;
    function storageKey() { return getProfileKey() ? `sonic_search:universalDiscoveryPreview:v1:${getProfileKey()}` : ""; }
    function hydrate() {
      scopeKey = storageKey(); state = model.normalizeState();
      if (scopeKey) try { state = model.normalizeState(JSON.parse(localStorage.getItem(scopeKey) || "{}")); } catch (_) {}
    }
    function persist() { if (scopeKey) try { localStorage.setItem(scopeKey, JSON.stringify(state)); } catch (_) {} }
    function stop() { generation += 1; try { player?.destroy(); } catch (_) {} player = null; host.replaceChildren(); playerBox.hidden = true; }
    function choose() {
      if (storageKey() !== scopeKey) hydrate();
      stop(); selection = loadState === "ready" ? model.ranked(tracks, state, { limit: 1 })[0] || null : null; current = selection?.candidate || null;
      if (current) { state = model.recordDelivery(state, current, new Date().toISOString(), selection.selectionLane); persist(); }
      render();
    }
    function render() {
      const c = copy(), loading = loadState === "loading", failed = loadState === "error";
      kicker.textContent = c.kicker; title.textContent = c.title; intro.textContent = c.intro;
      styleLabel.textContent = c.style; experienceLabel.textContent = c.experience; scopeNote.textContent = c.scope;
      const groups = model.catalogCoverage(catalog, tracks);
      const pending = { pt: "fontes em revisão", en: "sources under review", es: "fuentes en revisión" }[getLanguage()] || "fontes em revisão";
      styles.replaceChildren(...groups.map(g => { const label = groupLabels[getLanguage()]?.[g.slug] || g.label;
        const o = node("option", g.discoveryReady ? label : `${label} — ${pending}`); o.value = g.slug; o.disabled = !g.discoveryReady; return o; }));
      styles.value = state.group;
      experience.replaceChildren(...["beginner", "familiar", "expert"].map(value => { const o = node("option", c[value]); o.value = value; return o; }));
      experience.value = state.experienceByGroup[state.group] || "beginner";
      const g = groups.find(g => g.slug === state.group);
      root.setAttribute("aria-busy", String(loading));
      styles.disabled = loading || failed || !groups.some(group => group.discoveryReady);
      experience.disabled = loading || failed || !g?.discoveryReady;
      reset.disabled = loading || failed || (!state.history.some(h => h.group === state.group) && !state.deliveries.some(d => d.group === state.group));
      retry.hidden = loading || (!failed && (loadState !== "ready" || Boolean(current) || Boolean(g?.discoveryReady)));
      retry.textContent = failed ? c.retry : c.refresh;
      const playableCounts = {
        pt: (artists, songs) => `${artists} ${artists === 1 ? "artista" : "artistas"} para ouvir · ${songs} ${songs === 1 ? "música testada" : "músicas testadas"}`,
        en: (artists, songs) => `${artists} ${artists === 1 ? "artist" : "artists"} to listen to · ${songs} tested ${songs === 1 ? "song" : "songs"}`,
        es: (artists, songs) => `${artists} ${artists === 1 ? "artista" : "artistas"} para escuchar · ${songs} ${songs === 1 ? "canción probada" : "canciones probadas"}`
      };
      coverage.textContent = g ? (playableCounts[getLanguage()] || playableCounts.pt)(g.testedPlayableArtists, g.testedPlayableRecordings) : "";
      card.replaceChildren(); status.textContent = loading ? c.loading : failed ? c.error : "";
      if (current && !loading && !failed) {
        const artist = node("h4", current.artist), song = node("p", current.song, "universal-song");
        const credits = current.credits?.find(cr => cr.role === "composer")?.artist;
        const detail = node("p", `${credits ? `${c.composer}: ${credits} · ` : ""}${c.source}: YouTube · ${current.evidence.channelName}${current.explicit ? ` · ${c.explicit}` : ""}`, "universal-muted");
        const actions = node("div", "", "universal-actions");
        actions.append(button(c.play, () => play(current), "primary"), button(c.next, () => choose()));
        const reactions = node("div", "", "universal-reactions");
        for (const action of ["like", "pass", "known", "block"]) reactions.append(button(c[action], () => {
          if (!current) return; state = model.react(state, current, action); persist(); choose(); status.textContent = c.saved;
        }));
        const version = current.providerTitle && current.providerTitle !== current.song ? node("p", current.providerTitle, "universal-muted") : node("span");
        card.append(artist, song, version, node("p", model.explanation(current, state, getLanguage(), selection)), detail, node("p", c.evidence, "universal-muted"), actions, reactions);
        card.dataset.trackKey = current.key; card.dataset.artist = current.artist;
      } else {
        delete card.dataset.trackKey; delete card.dataset.artist;
        if (!loading && !failed) card.append(node("p", g?.expiredPlayableTracks && !g.discoveryReady ? c.expired : c.empty));
      }
      card.hidden = loading || failed;
      historySummary.textContent = c.history; catalogSummary.textContent = g ? `${c.catalog} · ${g.catalogTracks} ${c.reviewed}` : c.catalog; reset.textContent = c.clear;
      historyList.replaceChildren(...state.history.filter(h => h.group === state.group).slice(-20).reverse().map(h => node("li", `${h.artist} — ${h.song} · ${c[h.action]}`)));
      const references = catalog.filter(t => listening.groupForTrack(t) === state.group);
      const artistRows = [...new Set(references.map(t => t.artistKey))];
      catalogList.replaceChildren(...artistRows.map(id => {
        const rows = references.filter(t => t.artistKey === id), li = node("li"); li.append(node("strong", rows[0].artist));
        const p = node("p", rows.map(t => t.song).join(" · ")); li.append(p);
        // A reference link is explicitly external, never a promise of audio.
        if (rows[0].providerLinks?.[0]?.url?.startsWith("https://music.apple.com/")) li.append(link(c.apple, rows[0].providerLinks[0].url));
        return li;
      }));
    }
    async function loadYT() {
      if (scope.YT?.Player) return scope.YT;
      if (ytReady) return ytReady;
      ytReady = new Promise((resolve, reject) => {
        const prev = scope.onYouTubeIframeAPIReady, script = node("script"); script.src = "https://www.youtube.com/iframe_api";
        const timer = setTimeout(() => { script.remove(); ytReady = null; reject(new Error("timeout")); }, 15000);
        scope.onYouTubeIframeAPIReady = () => { clearTimeout(timer); if (typeof prev === "function") prev(); resolve(scope.YT); };
        script.onerror = () => { clearTimeout(timer); script.remove(); ytReady = null; reject(new Error("network")); }; document.head.append(script);
      }); return ytReady;
    }
    async function play(track) {
      if (nativeBusy || listening.playbackResult(track) !== "played") return;
      beforePlay(); stop(); const token = generation; playerBox.hidden = false;
      playerTitle.textContent = `${track.song} — ${track.artist}`; playerStatus.textContent = copy().opening; close.textContent = copy().close;
      provider.textContent = copy().external; provider.href = track.evidence.url; playerTitle.focus({ preventScroll: true });
      try {
        if (scope.Capacitor?.getPlatform?.() === "ios" || location.protocol === "capacitor:") {
          const plugin = scope.Capacitor?.Plugins?.YouTubePlayer;
          if (!plugin?.open) throw new Error("native_player_missing");
          nativeBusy = true; try { await plugin.open({ videoId: track.evidence.videoId, title: playerTitle.textContent.slice(0, 180) }); } finally { nativeBusy = false; }
          if (token === generation) playerStatus.textContent = copy().native; return;
        }
        const YT = await loadYT(); if (token !== generation) return;
        const mount = node("div"); host.replaceChildren(mount);
        player = new YT.Player(mount, { host: "https://www.youtube-nocookie.com", videoId: track.evidence.videoId,
          playerVars: { playsinline: 1, controls: 1, origin: location.origin, rel: 0 }, events: {
            onReady(e) { if (token !== generation) { e.target.destroy(); return; } const iframe = e.target.getIframe(); iframe.title = `YouTube: ${track.song} — ${track.artist}`; iframe.referrerPolicy = "strict-origin-when-cross-origin"; playerStatus.textContent = copy().ready; if (!document.hidden) e.target.playVideo(); },
            onStateChange(e) { if (token !== generation) return; if (e.data === 1 && document.hidden) { e.target.pauseVideo(); return; } playerStatus.textContent = e.data === 1 ? copy().playing : e.data === 2 ? copy().paused : e.data === 0 ? copy().ended : copy().ready; },
            onError() { if (token !== generation) return; playerStatus.textContent = copy().playbackError;
              // A failure in this session removes that source from further picks.
              track.playbackCheck = { url: track.evidence.url, result: "blocked", checkedAt: new Date().toISOString() }; }
          } });
      } catch (_) { if (token === generation) playerStatus.textContent = copy().playbackError; }
    }
    async function load() {
      if (loadState === "loading") return;
      const token = ++loadEpoch, restoreFocus = root.contains(document.activeElement);
      stop(); current = selection = null; loadState = "loading"; render();
      try {
        const results = await Promise.all(["data/universal-listening-pilot.json", "data/universal-catalog-pilot.json"].map(async url => {
          const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) }); if (!response.ok) throw new Error("catalog");
          const data = await response.json(); if (data.schemaVersion !== 1 || !Array.isArray(data.tracks)) throw new Error("schema"); return data.tracks;
        })); if (token !== loadEpoch) return;
        // Retain expired entries for honest availability messaging. The model
        // still excludes them from ranking, playback and reaction eligibility.
        tracks = results[0].filter(t => t && typeof t === "object" && !Array.isArray(t)); catalog = results[1];
        loadState = "ready"; choose();
      } catch (_) { if (token === loadEpoch) { loadState = "error"; render(); } }
      finally { if (token === loadEpoch && restoreFocus) title.focus({ preventScroll: true }); }
    }
    styles.addEventListener("change", () => { state.group = styles.value; persist(); choose(); });
    experience.addEventListener("change", () => { state.experienceByGroup[state.group] = experience.value; persist(); choose(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) try { player?.pauseVideo(); } catch (_) {} });
    scope.addEventListener("sonic:stop-universal-playback", () => stop());
    scope.addEventListener("sonic:profile-changed", () => { hydrate(); choose(); if (root.offsetHeight) title.focus({ preventScroll: true }); });
    scope.addEventListener("sonic:language-changed", () => render());
    scope.addEventListener("pagehide", () => stop());
    hydrate(); load(); return { stop, refresh: () => render() };
  }
  scope.SonicUniversalDiscoveryUi = { mount };
})(globalThis);

;
/* user-profile */
(function (global) {
  'use strict';
  const copy = {
    pt: {
      kicker: 'SUA PRESENÇA NO SONIC', title: 'Um perfil. Novas conexões.',
      intro: 'Apresente-se pelo que você gosta de ouvir. Você escolhe o que compartilhar.',
      login: 'Entre para criar seu perfil', loginHint: 'Use sua conta online para guardar foto e bio no site e no iPhone.',
      edit: 'Editar perfil', photo: 'Escolher foto', remove: 'Remover foto', photoHint: 'JPG, PNG ou WebP, até 8 MB. Recorte quadrado automático.',
      name: 'Como você quer ser chamado?', handle: 'Seu nome de usuário', handleHint: 'De 3 a 30 caracteres: letras sem acento, números e _.',
      bio: 'Sua bio', bioHint: 'Conte um pouco sobre você e o som que te move.',
      privacy: 'Quem pode ver seu perfil?', public: 'Aparecer para outras pessoas no Sonic',
      publicHint: 'Quem tem uma conta no Sonic poderá ver seu nome e @usuário.',
      sharePhoto: 'Mostrar minha foto', shareBio: 'Mostrar minha bio', shareStyles: 'Mostrar meus estilos favoritos',
      privateNote: 'Seu histórico, descartes, dados da conta e Sonic DNA não fazem parte do perfil público. Publicações que você fizer na comunidade continuam visíveis por suas próprias regras.',
      preview: 'É assim que as outras pessoas verão você', privateTitle: 'Por enquanto, só você.', privateHint: 'Ative a visibilidade para fazer parte da comunidade com este perfil.',
      save: 'Salvar perfil', saving: 'Salvando…', unsaved: 'Alterações ainda não salvas.', cancel: 'Descartar alterações', loading: 'Carregando seu perfil…',
      saved: 'Perfil salvo. Suas escolhas de visibilidade foram atualizadas.', retry: 'Tentar novamente',
      demo: 'Prévia local do editor — sem login real, sem envio de foto e sem publicação. As mudanças são descartadas ao recarregar.',
      privateBadge: 'Privado', publicBadge: 'Visível na comunidade', emptyBio: 'Sua bio pode começar com uma música.',
      errors: {
        login_required: 'Sua sessão expirou. Entre novamente para salvar.', profile_setup_required: 'O editor aguarda a atualização do banco. Nada foi publicado. Tente novamente depois da configuração.',
        music_api_disabled: 'O perfil online está indisponível nesta versão. Nada foi salvo.', profile_storage_unavailable: 'Não foi possível conectar. Suas alterações continuam na tela; tente salvar novamente.',
        username_taken: 'Esse @usuário já está em uso. Escolha outro.', invalid_username: 'Use de 3 a 30 letras sem acento, números ou _.',
        invalid_display_name: 'Informe um nome com até 80 caracteres.', invalid_bio: 'A bio deve ter até 280 caracteres.', invalid_privacy: 'Revise as escolhas de visibilidade.',
        invalid_photo: 'Não consegui abrir essa foto. Escolha um JPG, PNG ou WebP válido.', photo_too_large: 'A foto deve ter até 8 MB.',
        profile_text_not_allowed: 'Revise o nome e a bio para manter a comunidade respeitosa.', durable_rate_limit_required: 'A proteção de edições ainda não foi configurada. Nada foi salvo.',
        daily_music_api_limit_reached: 'Você fez muitas edições hoje. Tente novamente mais tarde.', photo_processing: 'Aguarde a preparação da foto antes de salvar.'
      }
    },
    en: {
      kicker: 'YOUR PLACE IN SONIC', title: 'One profile. New connections.', intro: 'Introduce yourself through the music you love. You choose what to share.',
      login: 'Sign in to create your profile', loginHint: 'Use your online account to keep your photo and bio on the web and iPhone.', edit: 'Edit profile',
      photo: 'Choose photo', remove: 'Remove photo', photoHint: 'JPG, PNG or WebP, up to 8 MB. Automatic square crop.',
      name: 'What should we call you?', handle: 'Your username', handleHint: '3–30 characters: unaccented letters, numbers and _.', bio: 'Your bio', bioHint: 'A little about you and the music that moves you.',
      privacy: 'Who can see your profile?', public: 'Appear to other people on Sonic', publicHint: 'People with a Sonic account can see your name and @username.',
      sharePhoto: 'Show my photo', shareBio: 'Show my bio', shareStyles: 'Show my favorite styles',
      privateNote: 'Your history, rejected tracks, account data and Sonic DNA are not part of your public profile. Community posts remain visible under their own rules.',
      preview: 'This is how other people will see you', privateTitle: 'Just you, for now.', privateHint: 'Enable visibility to join the community with this profile.',
      save: 'Save profile', saving: 'Saving…', unsaved: 'Changes not saved yet.', cancel: 'Discard changes', loading: 'Loading your profile…', saved: 'Profile saved. Visibility choices updated.', retry: 'Try again',
      demo: 'Local editor preview — no real login, photo upload or publication. Changes disappear on reload.', privateBadge: 'Private', publicBadge: 'Visible in the community', emptyBio: 'Your bio could start with a song.',
      errors: { login_required: 'Your session expired. Sign in again to save.', profile_setup_required: 'The editor needs the database update. Nothing was published. Try again after setup.', music_api_disabled: 'Online profiles are unavailable in this version. Nothing was saved.', profile_storage_unavailable: 'Could not connect. Your changes remain on screen; try saving again.', username_taken: 'That @username is taken. Choose another.', invalid_username: 'Use 3–30 unaccented letters, numbers or _.', invalid_display_name: 'Enter a name with up to 80 characters.', invalid_bio: 'Your bio must be 280 characters or fewer.', invalid_privacy: 'Review your visibility choices.', invalid_photo: 'Could not open that photo. Choose a valid JPG, PNG or WebP.', photo_too_large: 'Photos must be 8 MB or smaller.', profile_text_not_allowed: 'Review your name and bio to keep the community respectful.', durable_rate_limit_required: 'Edit protection has not been configured. Nothing was saved.', daily_music_api_limit_reached: 'Too many edits today. Try again later.', photo_processing: 'Wait for the photo to finish processing before saving.' }
    },
    es: {
      kicker: 'TU ESPACIO EN SONIC', title: 'Un perfil. Nuevas conexiones.', intro: 'Preséntate a través de la música que te gusta. Tú eliges qué compartir.',
      login: 'Entra para crear tu perfil', loginHint: 'Usa tu cuenta online para guardar foto y bio en la web y el iPhone.', edit: 'Editar perfil',
      photo: 'Elegir foto', remove: 'Quitar foto', photoHint: 'JPG, PNG o WebP, hasta 8 MB. Recorte cuadrado automático.',
      name: '¿Cómo quieres que te llamemos?', handle: 'Tu nombre de usuario', handleHint: 'De 3 a 30 caracteres: letras sin acento, números y _.', bio: 'Tu bio', bioHint: 'Un poco sobre ti y la música que te mueve.',
      privacy: '¿Quién puede ver tu perfil?', public: 'Aparecer para otras personas en Sonic', publicHint: 'Quienes tengan una cuenta en Sonic podrán ver tu nombre y @usuario.',
      sharePhoto: 'Mostrar mi foto', shareBio: 'Mostrar mi bio', shareStyles: 'Mostrar mis estilos favoritos',
      privateNote: 'Tu historial, pistas descartadas, datos de cuenta y Sonic DNA no forman parte del perfil público. Las publicaciones de la comunidad siguen sus propias reglas.',
      preview: 'Así te verán otras personas', privateTitle: 'Por ahora, solo tú.', privateHint: 'Activa la visibilidad para participar en la comunidad con este perfil.',
      save: 'Guardar perfil', saving: 'Guardando…', unsaved: 'Cambios aún no guardados.', cancel: 'Descartar cambios', loading: 'Cargando tu perfil…', saved: 'Perfil guardado. Visibilidad actualizada.', retry: 'Intentar de nuevo',
      demo: 'Vista previa local — sin login real, envío de foto ni publicación. Los cambios desaparecen al recargar.', privateBadge: 'Privado', publicBadge: 'Visible en la comunidad', emptyBio: 'Tu bio puede empezar con una canción.',
      errors: { login_required: 'Tu sesión caducó. Entra de nuevo para guardar.', profile_setup_required: 'El editor necesita actualizar la base de datos. Nada se publicó. Inténtalo después de la configuración.', music_api_disabled: 'El perfil online no está disponible en esta versión. Nada se guardó.', profile_storage_unavailable: 'No se pudo conectar. Tus cambios siguen en pantalla; intenta guardar de nuevo.', username_taken: 'Ese @usuario ya está en uso. Elige otro.', invalid_username: 'Usa de 3 a 30 letras sin acento, números o _.', invalid_display_name: 'Escribe un nombre de hasta 80 caracteres.', invalid_bio: 'La bio debe tener hasta 280 caracteres.', invalid_privacy: 'Revisa las opciones de visibilidad.', invalid_photo: 'No pude abrir esa foto. Elige un JPG, PNG o WebP válido.', photo_too_large: 'La foto debe tener hasta 8 MB.', profile_text_not_allowed: 'Revisa el nombre y la bio para mantener una comunidad respetuosa.', durable_rate_limit_required: 'La protección de ediciones aún no está configurada. Nada se guardó.', daily_music_api_limit_reached: 'Demasiadas ediciones hoy. Inténtalo más tarde.', photo_processing: 'Espera a que se prepare la foto antes de guardar.' }
    }
  };
  const additions = {
    pt: { shareLink: 'Permitir que qualquer pessoa com o link veja meu perfil, mesmo sem conta', linkBadge: 'Público por link', publicHint: 'Seu nome e @usuário aparecem na comunidade. O acesso pelo link segue a escolha abaixo.', preferences: 'Seu gosto musical', preferencesHint: 'Escolha até 12 estilos para orientar suas descobertas. Compartilhar essas escolhas é opcional.', findStyle: 'Buscar estilo', share: 'Compartilhar perfil', signout: 'Sair da conta', copied: 'Link do perfil copiado.', manualLink: 'Copie este link', sharePrivate: 'Ative a visibilidade e salve para compartilhar seu perfil.', publicTitle: 'Perfil da comunidade', close: 'Fechar perfil', publicLogin: 'Entre para ver este perfil', unavailable: 'Este perfil não está disponível.', noStyles: 'Nenhum estilo encontrado.', preferenceLimit: 'Você pode escolher até 12 estilos.', selected: 'selecionados', draftRestored: 'Recuperamos suas alterações. Revise antes de salvar.' },
    en: { shareLink: 'Let anyone with the link view my profile, even without an account', linkBadge: 'Public by link', publicHint: 'Your name and @username appear in the community. Link access follows your choice below.', preferences: 'Your music taste', preferencesHint: 'Choose up to 12 styles to guide your discoveries. Sharing these choices is optional.', findStyle: 'Find a style', share: 'Share profile', signout: 'Sign out', copied: 'Profile link copied.', manualLink: 'Copy this link', sharePrivate: 'Enable visibility and save before sharing your profile.', publicTitle: 'Community profile', close: 'Close profile', publicLogin: 'Sign in to view this profile', unavailable: 'This profile is unavailable.', noStyles: 'No styles found.', preferenceLimit: 'You can choose up to 12 styles.', selected: 'selected', draftRestored: 'Your changes were recovered. Review them before saving.' },
    es: { shareLink: 'Permitir que cualquiera con el enlace vea mi perfil, incluso sin cuenta', linkBadge: 'Público por enlace', publicHint: 'Tu nombre y @usuario aparecen en la comunidad. El acceso por enlace sigue tu elección de abajo.', preferences: 'Tu gusto musical', preferencesHint: 'Elige hasta 12 estilos para orientar tus descubrimientos. Compartir estas elecciones es opcional.', findStyle: 'Buscar estilo', share: 'Compartir perfil', signout: 'Cerrar sesión', copied: 'Enlace del perfil copiado.', manualLink: 'Copia este enlace', sharePrivate: 'Activa la visibilidad y guarda para compartir tu perfil.', publicTitle: 'Perfil de la comunidad', close: 'Cerrar perfil', publicLogin: 'Entra para ver este perfil', unavailable: 'Este perfil no está disponible.', noStyles: 'No se encontraron estilos.', preferenceLimit: 'Puedes elegir hasta 12 estilos.', selected: 'seleccionados', draftRestored: 'Recuperamos tus cambios. Revísalos antes de guardar.' }
  };
  for (const lang of Object.keys(copy)) { Object.assign(copy[lang], additions[lang]); copy[lang].errors.invalid_preferences = additions[lang].preferenceLimit; }
  const normalizeSearch = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function validate(draft) {
    if (!draft.displayName.trim() || [...draft.displayName.trim()].length > 80 || /[\u0000-\u001f\u007f]/.test(draft.displayName)) return 'invalid_display_name';
    if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(draft.username.trim().toLowerCase())) return 'invalid_username';
    if ([...draft.bio.trim()].length > 280) return 'invalid_bio';
    return '';
  }
  function project(draft, styles = []) {
    if (!draft.privacy.public) return null;
    return { displayName: draft.displayName, username: draft.username,
      bio: draft.privacy.bio ? draft.bio : '', photo: draft.privacy.photo,
      styles: draft.privacy.styles ? styles : [] };
  }
  function mount(root, adapter) {
    if (!root || root.dataset.profileMounted) return null;
    root.dataset.profileMounted = 'true';
    const $ = selector => root.querySelector(selector);
    const form = $('form'), name = $('[name=displayName]'), handle = $('[name=username]'), bio = $('[name=bio]');
    const styleSearch = $('[data-profile-style-search]'), styleOptions = $('[data-profile-style-options]');
    let selectedStyles = new Set();
    const photoInput = $('[name=photo]'), status = $('[data-profile-status]');
    const save = $('[data-profile-save]'), edit = $('[data-profile-edit]');
    const controls = { link: $('[name=shareLink]'), public: $('[name=public]'), photo: $('[name=sharePhoto]'), bio: $('[name=shareBio]'), styles: $('[name=shareStyles]') };
    const local = /^(localhost|127\.0\.0\.1)$/.test(global.location.hostname);
    const query = new URLSearchParams(global.location.search);
    const previewMode = local && query.get('qa') === '1' && query.get('profilePreview') === '1';
    let userId = '', generation = 0, saveRevision = 0, loaded = false, loading = false, attempted = false, busy = false, dirty = false, editing = false;
    let savedRow = null, avatarUrl = '', photoData = '', photoPreparing = false, photoGeneration = 0, removePhoto = false, timer = 0;
    const loginRetry = document.createElement('button'); loginRetry.type = 'button'; loginRetry.hidden = true; status.after(loginRetry);
    loginRetry.addEventListener('click', () => { persistDraft(); adapter.signIn(); });
    function c() { return copy[adapter.language()] || copy.pt; }
    function tell(key, error = false) {
      status.textContent = c().errors[key] || c()[key] || c().errors.profile_storage_unavailable;
      status.classList.toggle('error', error);
      status.setAttribute('role', error ? 'alert' : 'status');
      loginRetry.hidden = key !== 'login_required';
    }
    function draft() {
      return { displayName: name.value, username: handle.value.toLowerCase(), bio: bio.value,
        preferences: [...selectedStyles], privacy: Object.fromEntries(Object.entries(controls).map(([key, el]) => [key, el.checked])) };
    }
    function setAvatar(el, url, label) {
      el.replaceChildren();
      if (/^(https?:\/\/|data:image\/jpeg;base64,)/.test(url || '')) {
        const img = document.createElement('img'); img.src = url; img.alt = ''; img.width = 80; img.height = 80; img.referrerPolicy = 'no-referrer';
        img.onerror = () => { el.textContent = (label || 'S').slice(0, 1).toUpperCase(); };
        el.append(img);
      } else el.textContent = (label || 'S').slice(0, 1).toUpperCase();
    }
    function renderPreview() {
      const value = draft(), view = project(value, value.preferences);
      const photo = photoData ? `data:image/jpeg;base64,${photoData}` : removePhoto ? '' : avatarUrl;
      setAvatar($('[data-profile-avatar]'), photo, value.displayName);
      $('[data-profile-own-name]').textContent = savedRow?.display_name || value.displayName;
      $('[data-profile-own-handle]').textContent = savedRow?.username ? `@${savedRow.username}` : '';
      $('[data-profile-own-bio]').textContent = savedRow?.bio || '';
      $('[data-profile-own-bio]').hidden = !savedRow?.bio;
      renderStyleChips($('[data-profile-own-styles]'), savedRow?.musical_preferences || []);
      $('[data-profile-share]').hidden = editing || !savedRow?.profile_public;
      $('[data-profile-signout]').disabled = busy;
      $('[data-profile-style-count]').textContent = `${selectedStyles.size}/12 ${c().selected}`;
      $('[data-profile-private-preview]').hidden = Boolean(view);
      $('[data-profile-public-preview]').hidden = !view;
      if (view) {
        setAvatar($('[data-profile-preview-avatar]'), view.photo ? photo : '', view.displayName);
        $('[data-profile-preview-name]').textContent = view.displayName || c().name;
        $('[data-profile-preview-handle]').textContent = value.username ? `@${value.username}` : '@sonic';
        $('[data-profile-preview-bio]').textContent = view.bio;
        $('[data-profile-preview-bio]').hidden = !view.bio;
        const styles = $('[data-profile-preview-styles]'); styles.replaceChildren();
        for (const style of view.styles.slice(0, 12)) {
          const span = document.createElement('span'); span.textContent = adapter.styleLabel?.(style) || style; styles.append(span);
        }
      }
      $('[data-profile-bio-count]').textContent = `${[...bio.value].length}/280`;
      $('[data-profile-badge]').textContent = savedRow?.profile_public === true ? (savedRow.profile_link_public ? c().linkBadge : c().publicBadge) : c().privateBadge;
      for (const key of ['link', 'photo', 'bio', 'styles']) controls[key].disabled = !value.privacy.public || busy;
      $('[data-profile-remove]').disabled = busy || (!photoData && !avatarUrl);
    }
    function render() {
      root.querySelectorAll('[data-profile-copy]').forEach(el => { el.textContent = c()[el.dataset.profileCopy] || ''; });
      loginRetry.textContent = c().login;
      $('[data-profile-demo]').hidden = !previewMode;
      $('[data-profile-login-panel]').hidden = Boolean(userId);
      $('[data-profile-content]').hidden = !userId || !loaded;
      $('[data-profile-retry]').hidden = !userId || loaded || loading;
      form.hidden = !editing; $('.user-profile-layout').hidden = !editing;
      edit.hidden = editing || !loaded;
      root.setAttribute('aria-busy', String(busy || loading));
      form.querySelectorAll('input,textarea,button').forEach(el => { el.disabled = busy; });
      save.textContent = busy ? c().saving : c().save;
      save.disabled = busy || photoPreparing || !dirty;
      renderPreview();
    }
    function resetDraft() {
      const row = savedRow || {};
      name.value = row.display_name || adapter.suggestName() || '';
      handle.value = row.username || adapter.suggestUsername() || '';
      bio.value = row.bio || '';
      selectedStyles = new Set(row.musical_preferences || []); styleSearch.value = ''; renderStyleOptions();
      controls.public.checked = row.profile_public === true;
      controls.link.checked = row.profile_public === true ? row.profile_link_public === true : true;
      controls.photo.checked = row.show_avatar === true;
      controls.bio.checked = row.show_bio === true;
      controls.styles.checked = row.show_styles === true;
      photoData = ''; removePhoto = false; photoPreparing = false; photoGeneration++; photoInput.value = ''; dirty = false;
      render();
    }
    async function call(body, username = '') {
      const owner = userId, requestGeneration = generation;
      const session = await adapter.freshSession();
      if (!session?.access_token || session.user?.id !== owner || owner !== userId || requestGeneration !== generation) throw new Error('login_required');
      const response = await fetch(`${adapter.endpoint()}${username ? `?username=${encodeURIComponent(username)}` : ''}`, {
        method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'profile_storage_unavailable');
      return result;
    }
    async function load() {
      if (!userId || loading) return;
      const token = generation; loading = true; attempted = true; tell('loading'); render();
      try {
        const result = previewMode ? { profile: { display_name: 'Sonic Listener', username: 'sonic_listener', bio: '', musical_preferences: ['organic_house', 'idm'] } } : await call();
        if (token !== generation) return;
        savedRow = result.profile; avatarUrl = result.avatarUrl || ''; loaded = true; editing = !savedRow;
        if (!previewMode) adapter.onLoaded?.(savedRow, avatarUrl);
        resetDraft(); status.textContent = ''; restoreDraft();
      } catch (error) { if (token === generation) tell(error.message, true); }
      finally { if (token === generation) { loading = false; render(); } }
    }
    function sync() {
      const id = previewMode ? 'local-profile-editor-preview' : adapter.session()?.user?.id || '';
      if (id !== userId) {
        generation++; userId = id; loaded = false; loading = false; attempted = false; busy = false; savedRow = null; avatarUrl = ''; editing = false;
        status.textContent = ''; resetDraft(); if (publicDialog.open) void openPublicProfile(publicHandle);
      }
      render();
      if (userId && !loaded && !loading && !attempted) void load();
    }
    async function choosePhoto(file) {
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { tell('photo_too_large', true); return; }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { tell('invalid_photo', true); return; }
      const token = generation, selection = ++photoGeneration;
      photoPreparing = true; render();
      const url = URL.createObjectURL(file);
      try {
        const img = new Image(); img.src = url; await img.decode();
        if (!img.width || !img.height || img.width * img.height > 40000000) throw new Error('invalid_photo');
        const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 512;
        const size = Math.min(img.width, img.height);
        canvas.getContext('2d').drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 512, 512);
        const data = canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
        if (!data || data.length > 699052) throw new Error('invalid_photo');
        if (token !== generation || selection !== photoGeneration) return;
        photoData = data; removePhoto = false; dirty = true; tell('unsaved');
      } catch (error) { if (token === generation && selection === photoGeneration) tell(error.message, true); }
      finally { URL.revokeObjectURL(url); if (token === generation && selection === photoGeneration) { photoPreparing = false; render(); } }
    }
    edit.addEventListener('click', () => { editing = true; resetDraft(); status.textContent = ''; name.focus(); });
    $('[data-profile-cancel]').addEventListener('click', () => { editing = false; clearStoredDraft(); resetDraft(); status.textContent = ''; edit.focus(); });
    $('[data-profile-photo]').addEventListener('click', () => photoInput.click());
    photoInput.addEventListener('change', () => void choosePhoto(photoInput.files?.[0]));
    $('[data-profile-remove]').addEventListener('click', () => { photoGeneration++; photoPreparing = false; photoData = ''; removePhoto = true; dirty = true; photoInput.value = ''; tell('unsaved'); render(); });
    form.addEventListener('input', event => { if (event.target !== photoInput && event.target !== styleSearch && !event.target.matches('[data-style]')) { dirty = true; tell('unsaved'); render(); } });
    $('[data-profile-login]').addEventListener('click', () => { persistDraft(); adapter.signIn(); });
    $('[data-profile-signout]').addEventListener('click', () => { clearStoredDraft(); adapter.signOut?.(); });
    $('[data-profile-share]').addEventListener('click', () => void shareProfile(savedRow?.username));
    styleSearch.addEventListener('input', renderStyleOptions);
    styleOptions.addEventListener('change', event => {
      const input = event.target;
      if (!input.matches('input[data-style]')) return;
      if (input.checked && selectedStyles.size >= 12) { input.checked = false; tell('preferenceLimit', true); return; }
      if (input.checked) selectedStyles.add(input.dataset.style); else selectedStyles.delete(input.dataset.style);
      dirty = true; tell('unsaved'); render();
    });
    $('[data-profile-retry]').addEventListener('click', () => void load());
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !dirty) return;
      if (photoPreparing) { tell('photo_processing', true); return; }
      const body = draft(), invalid = validate(body);
      [name, handle, bio].forEach(el => el.removeAttribute('aria-invalid'));
      if (invalid) { tell(invalid, true); const field = ({ invalid_display_name: name, invalid_username: handle, invalid_bio: bio }[invalid]); field.setAttribute('aria-invalid', 'true'); field.focus(); return; }
      const token = generation; saveRevision++; busy = true; tell('saving'); render();
      try {
        const result = previewMode ? {
          profile: { ...savedRow, display_name: body.displayName.trim(), username: body.username.trim(), bio: body.bio.trim(),
            musical_preferences: body.preferences, profile_public: body.privacy.public, profile_link_public: body.privacy.public && body.privacy.link, show_avatar: body.privacy.photo, show_bio: body.privacy.bio, show_styles: body.privacy.styles },
          avatarUrl: photoData ? `data:image/jpeg;base64,${photoData}` : removePhoto ? '' : avatarUrl
        } : await call({ ...body, ...(photoData ? { photo: photoData } : {}), removePhoto });
        if (token !== generation) return;
        savedRow = result.profile; avatarUrl = result.avatarUrl || ''; editing = false;
        if (!previewMode) adapter.onSaved(savedRow, avatarUrl);
        clearStoredDraft(); resetDraft(); tell('saved'); edit.focus();
      } catch (error) { if (token === generation) { tell(error.message, true); if (error.message === 'username_taken') { handle.setAttribute('aria-invalid', 'true'); handle.focus(); } if (error.message === 'login_required') persistDraft(); } }
      finally { if (token === generation) { busy = false; render(); if (handle.getAttribute("aria-invalid") === "true") handle.focus(); } }
    });
    function renderStyleChips(container, styles) {
      container.replaceChildren();
      for (const style of styles.slice(0, 12)) { const chip = document.createElement('span'); chip.textContent = adapter.styleLabel?.(style) || style; container.append(chip); }
    }
    function renderStyleOptions() {
      const q = normalizeSearch(styleSearch.value);
      const styles = (adapter.styles?.() || []).filter(style => normalizeSearch(adapter.styleLabel?.(style) || style).includes(q));
      styleOptions.replaceChildren();
      for (const style of styles) {
        const label = document.createElement('label'); label.className = 'profile-choice';
        const input = document.createElement('input'); input.type = 'checkbox'; input.dataset.style = style; input.checked = selectedStyles.has(style); input.disabled = busy;
        const title = document.createElement('span'); title.textContent = adapter.styleLabel?.(style) || style;
        label.append(input, title); styleOptions.append(label);
      }
      if (!styles.length) styleOptions.textContent = c().noStyles;
    }
    // Session storage is scoped to the account, short lived, and contains no photo.
    // Returning through OAuth can recover text; a different account cannot inherit it.
    function persistDraft() {
      if (!userId || !dirty || previewMode) return;
      try { sessionStorage.setItem('sonic.profile.pending', JSON.stringify({ owner: userId, expires: Date.now() + 30 * 60 * 1000, value: draft() })); } catch (_) {}
    }
    function clearStoredDraft() { try { sessionStorage.removeItem('sonic.profile.pending'); } catch (_) {} }
    function restoreDraft() {
      let pending; try { pending = JSON.parse(sessionStorage.getItem('sonic.profile.pending') || 'null'); } catch (_) {}
      if (!pending) return;
      clearStoredDraft();
      if (pending.owner !== userId || pending.expires < Date.now()) return;
      const value = pending.value;
      if (!value || typeof value.displayName !== 'string' || !value.privacy) return;
      name.value = value.displayName; handle.value = value.username || ''; bio.value = value.bio || '';
      selectedStyles = new Set((value.preferences || []).filter(style => (adapter.styles?.() || []).includes(style)).slice(0, 12));
      for (const [key, input] of Object.entries(controls)) input.checked = value.privacy[key] === true;
      dirty = true; editing = true; renderStyleOptions(); render(); tell('draftRestored');
    }
    function profileLink(username) {
      const url = new URL(global.location.pathname, global.location.origin);
      url.searchParams.set('profile', username); url.searchParams.set('lang', adapter.language()); return url.href;
    }
    async function shareProfile(username, target = root) {
      if (!username || (target === root && !savedRow?.profile_public)) { tell('sharePrivate'); return; }
      const link = profileLink(username);
      try { await navigator.clipboard.writeText(link); if (target === root) tell('copied'); else publicStatus.textContent = c().copied; }
      catch (_) { const panel = target.querySelector('[data-profile-link-panel]'); panel.hidden = false; const input = target.querySelector('[data-profile-link]'); input.value = link; input.focus(); input.select(); }
    }
    const publicDialog = document.createElement('dialog'); publicDialog.className = 'user-profile-card user-public-profile';
    publicDialog.setAttribute('aria-labelledby', 'publicProfileTitle');
    publicDialog.innerHTML = '<header><h4 id="publicProfileTitle"></h4><button type="button" data-public-close></button></header><p data-public-status role="status"></p><button type="button" data-public-login hidden></button><button type="button" data-public-retry hidden></button><div data-public-body hidden><div class="user-profile-identity"><div class="user-profile-avatar" data-public-avatar aria-hidden="true"></div><div><strong data-public-name></strong><p data-public-handle></p></div></div><p data-public-bio></p><div class="user-profile-styles" data-public-styles></div><div class="user-profile-actions"><button type="button" data-public-share></button></div><label data-profile-link-panel hidden><span data-public-link-label></span><input data-profile-link readonly type="url" /></label></div>';
    document.body.append(publicDialog);
    const p$ = selector => publicDialog.querySelector(selector), publicStatus = p$('[data-public-status]');
    let publicHandle = '', publicGeneration = 0;
    p$('[data-public-close]').addEventListener('click', () => publicDialog.close());
    publicDialog.addEventListener('close', () => { publicGeneration++; p$('[data-public-body]').hidden = true; p$('[data-public-avatar]').replaceChildren(); });
    p$('[data-public-login]').addEventListener('click', () => { const url = new URL(global.location.href); url.searchParams.set('profile', publicHandle); history.replaceState(null, '', url); publicDialog.close(); adapter.signIn(); });
    p$('[data-public-retry]').addEventListener('click', () => void openPublicProfile(publicHandle));
    p$('[data-public-share]').addEventListener('click', () => void shareProfile(publicHandle, publicDialog));
    async function openPublicProfile(username) {
      if (!/^[a-z0-9][a-z0-9_]{2,29}$/.test(username || '')) return;
      publicHandle = username; const token = ++publicGeneration, owner = userId;
      p$('#publicProfileTitle').textContent = c().publicTitle;
      p$('[data-public-close]').textContent = c().close; p$('[data-public-login]').textContent = c().publicLogin;
      p$('[data-public-share]').textContent = c().share; p$('[data-public-retry]').textContent = c().retry; p$('[data-public-link-label]').textContent = c().manualLink;
      p$('[data-public-body]').hidden = true; p$('[data-profile-link-panel]').hidden = true; p$('[data-public-retry]').hidden = true;
      p$('[data-public-avatar]').replaceChildren(); p$('[data-public-login]').hidden = !!userId;
      publicStatus.textContent = c().loading; p$('[data-public-login]').hidden = true;
      if (!publicDialog.open) publicDialog.showModal();
      try {
        let result;
        if (userId) result = await call(undefined, username);
        else {
          const response = await fetch(`${adapter.endpoint()}?username=${encodeURIComponent(username)}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
          result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'profile_storage_unavailable');
        }
        if (token !== publicGeneration || owner !== userId || !publicDialog.open) return;
        const profile = result.publicProfile;
        p$('[data-public-name]').textContent = profile.displayName; p$('[data-public-handle]').textContent = `@${profile.username}`;
        p$('[data-public-bio]').textContent = profile.bio; p$('[data-public-bio]').hidden = !profile.bio;
        renderStyleChips(p$('[data-public-styles]'), profile.styles || []); setAvatar(p$('[data-public-avatar]'), profile.avatarUrl, profile.displayName);
        p$('[data-public-body]').hidden = false; publicStatus.textContent = '';
      } catch (error) {
        if (token !== publicGeneration || owner !== userId) return;
        publicStatus.textContent = error.message === 'profile_not_found' ? c().unavailable : error.message === 'login_required' ? c().publicLogin : (c().errors[error.message] || c().errors.profile_storage_unavailable);
        p$('[data-public-login]').hidden = error.message !== 'login_required';
        p$('[data-public-retry]').hidden = error.message === 'profile_not_found';
      }
    }
    global.addEventListener('beforeunload', event => { if (dirty && !previewMode) { event.preventDefault(); event.returnValue = ''; } });
    global.addEventListener('sonic:profile-changed', sync);
    global.addEventListener('sonic:online-session-changed', sync);
    global.addEventListener('sonic:language-changed', () => { renderStyleOptions(); render(); });
    // Refresh owner photo capabilities only when this card is visible; never publish a URL.
    timer = global.setInterval(async () => {
      if (!userId || !loaded || busy || previewMode || !root.getBoundingClientRect().height || document.hidden) return;
      const token = generation, revision = saveRevision;
      try {
        const result = await call();
        // A refresh started before an editor save cannot restore its older
        // name, privacy choices or photo after that save has completed.
        if (token !== generation || revision !== saveRevision || busy) return;
        if (!editing && !dirty) {
          savedRow = result.profile; avatarUrl = result.avatarUrl || ''; adapter.onLoaded?.(savedRow, avatarUrl); resetDraft();
        } else if (result.profile?.avatar_path === savedRow?.avatar_path) {
          // Renew the saved photo, not the in-progress draft or chosen replacement.
          avatarUrl = result.avatarUrl || ''; renderPreview();
        }
      } catch (_) {}
    }, 45000);
    sync();
    const incoming = query.get('profile'); if (incoming) void openPublicProfile(incoming.toLowerCase());
    return { sync, openPublicProfile, destroy() { clearInterval(timer); publicDialog.remove(); } };
  }
  global.SonicUserProfile = { mount, validate, project };
  if (typeof module === 'object' && module.exports) module.exports = { validate, project };
})(typeof window !== 'undefined' ? window : globalThis);

;
/* privacy-requests */
(function (root) {
  'use strict';
  const copy = {
    pt: { title: 'Conta, dados e atendimento', intro: 'Solicite exclusão da conta online, cópia ou correção dos dados e análise de reembolso. Apagar dados deste aparelho não exclui a conta online.', kind: 'Tipo de solicitação', delete_account: 'Excluir minha conta e dados online', export: 'Receber cópia dos dados online', correction: 'Corrigir dados', refund: 'Cancelamento, arrependimento ou reembolso', message: 'Detalhes (opcional, até 2.000 caracteres). Não envie senhas, CPF ou dados de cartão.', confirm: 'Confirmo que quero solicitar a exclusão da minha conta e dos dados online associados.', send: 'Registrar solicitação', refresh: 'Consultar meus protocolos', login: 'Entre na sua conta para registrar ou consultar solicitações.', signIn: 'Entrar na conta', pending: 'Registrando…', receipt: 'Solicitação registrada. Protocolo: ', notice: 'O registro inicia o atendimento; a exclusão ou o reembolso depende do processamento. Você receberá uma resposta no e-mail da conta. Assinaturas da loja também podem ser gerenciadas nos ajustes da loja.', empty: 'Nenhum protocolo encontrado.', failure: 'Não foi possível confirmar o registro. Tente novamente com o mesmo pedido ou escreva para pedropfpj@gmail.com. Guarde o protocolo se ele já foi exibido.', open: 'Recebido', processing: 'Em atendimento', completed: 'Concluído', awaiting_user: 'Aguardando sua resposta', closed_with_reason: 'Encerrado com justificativa enviada por e-mail' },
    en: { title: 'Account, data and support', intro: 'Request account deletion, a copy or correction of your data, or a refund review. Clearing this device does not delete your online account.', kind: 'Request type', delete_account: 'Delete my account and online data', export: 'Get a copy of my online data', correction: 'Correct my data', refund: 'Cancellation, withdrawal or refund', message: 'Details (optional, up to 2,000 characters). Do not send passwords, government IDs or card details.', confirm: 'I confirm that I want to request deletion of my account and associated online data.', send: 'Submit request', refresh: 'View my requests', login: 'Sign in to submit or view requests.', signIn: 'Sign in', pending: 'Submitting…', receipt: 'Request received. Reference: ', notice: 'Submitting starts the support process; deletion or refund requires processing. We will respond to your account email. Store subscriptions can also be managed in store settings.', empty: 'No requests found.', failure: 'Could not confirm receipt. Retry the same request or email pedropfpj@gmail.com. Keep any reference already shown.', open: 'Received', processing: 'In progress', completed: 'Completed', awaiting_user: 'Awaiting your response', closed_with_reason: 'Closed with explanation sent by email' },
    es: { title: 'Cuenta, datos y atención', intro: 'Solicita la eliminación de tu cuenta, copia o corrección de datos o revisión de reembolso. Borrar este dispositivo no elimina tu cuenta online.', kind: 'Tipo de solicitud', delete_account: 'Eliminar mi cuenta y datos online', export: 'Recibir copia de mis datos online', correction: 'Corregir mis datos', refund: 'Cancelación, desistimiento o reembolso', message: 'Detalles (opcional, hasta 2.000 caracteres). No envíes contraseñas, documentos ni datos de tarjeta.', confirm: 'Confirmo que quiero solicitar la eliminación de mi cuenta y sus datos online.', send: 'Registrar solicitud', refresh: 'Consultar mis solicitudes', login: 'Entra para registrar o consultar solicitudes.', signIn: 'Entrar', pending: 'Registrando…', receipt: 'Solicitud recibida. Referencia: ', notice: 'El registro inicia la atención; la eliminación o el reembolso requiere procesamiento. Recibirás una respuesta en el correo de la cuenta. Las suscripciones también se gestionan en los ajustes de la tienda.', empty: 'No hay solicitudes.', failure: 'No se pudo confirmar el registro. Reintenta la misma solicitud o escribe a pedropfpj@gmail.com. Guarda la referencia si ya se mostró.', open: 'Recibida', processing: 'En proceso', completed: 'Completada', awaiting_user: 'Esperando tu respuesta', closed_with_reason: 'Cerrada con explicación enviada por correo' }
  };
  function mount(card, adapter) {
    if (!card) return null;
    const $ = selector => card.querySelector(selector), form = $('form');
    const status = $('[data-request-status]'), list = $('[data-request-list]');
    let account = '', generation = 0, busy = false, requestId = '', signature = '';
    const c = () => copy[adapter.language()] || copy.pt;
    function sync() {
      const next = adapter.session()?.user?.id || '';
      if (account !== next) { account = next; generation++; requestId = ''; signature = ''; form.reset(); list.replaceChildren(); status.textContent = ''; }
      card.querySelectorAll('[data-request-copy]').forEach(el => { el.textContent = c()[el.dataset.requestCopy] || ''; });
      $('[data-request-login]').hidden = Boolean(account);
      form.hidden = !account;
      $('[data-request-confirm]').hidden = form.elements.kind.value !== 'delete_account';
      form.elements.confirmDeletion.required = form.elements.kind.value === 'delete_account';
    }
    function lock(value) {
      busy = value;
      form.querySelectorAll('button,input,textarea,select').forEach(el => { el.disabled = value; });
      card.setAttribute('aria-busy', String(value));
    }
    async function call(body) {
      const user = account, session = await adapter.freshSession();
      if (!user || !session?.access_token || session.user?.id !== user) throw new Error('login_required');
      const response = await fetch(adapter.endpoint(), { method: body ? 'POST' : 'GET', cache: 'no-store',
        signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'request_failed');
      return result;
    }
    function renderRows(rows) {
      list.replaceChildren();
      if (!rows.length) { list.textContent = c().empty; return; }
      for (const row of rows) {
        const li = document.createElement('li');
        li.textContent = `${c()[row.kind] || row.kind} — ${c()[row.status] || row.status} — ${row.id} — ${new Date(row.created_at).toLocaleDateString(adapter.language())}`;
        list.append(li);
      }
    }
    form.addEventListener('change', sync);
    $('[data-request-signin]').addEventListener('click', adapter.signIn);
    $('[data-request-refresh]').addEventListener('click', async () => {
      if (busy) return;
      const current = generation; lock(true);
      try { const result = await call(); if (current === generation) renderRows(result.requests); }
      catch (_) { if (current === generation) status.textContent = c().failure; }
      finally { lock(false); }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      const current = generation;
      const body = { kind: form.elements.kind.value, message: form.elements.message.value,
        confirmDeletion: form.elements.confirmDeletion.checked };
      const next = JSON.stringify(body);
      if (!requestId || signature !== next) { requestId = crypto.randomUUID(); signature = next; }
      body.requestId = requestId;
      lock(true); status.textContent = c().pending;
      try {
        const result = await call(body);
        if (current !== generation) return;
        status.textContent = `${c().receipt}${result.request.id}. ${c()[result.request.status] || result.request.status}.`;
        renderRows([result.request]);
        // Preserve the idempotency key for a repeated click on the same request.
      } catch (_) { if (current === generation) status.textContent = c().failure; }
      finally { lock(false); }
    });
    sync();
    return { sync };
  }
  root.SonicPrivacyRequests = { mount };
})(window);

;
/* web-genres */
(function (root, factory) {
  "use strict";
  const registry = factory();
  root.SonicWebGenres = registry;
  if (typeof module === "object" && module.exports) module.exports = registry;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  // Passive metadata: native builds may read these IDs to deny web-only rows.
  // UI and recommendation eligibility remain controlled by the web audience gate.
  const requiredTags = ["web_genres_v1", "recording_identity_verified", "editorial_membership_verified", "provider_preview_verified"];
  // Header-only snapshots have a separate contract. They cannot assert decoded audio.
  const headerTags = [...requiredTags.slice(0, 3), "provider_headers_checked"];
  // Only the listed additions can use header receipts inside a decoded
  // catalog. Never select a weaker contract from a row's own source tags.
  const additionTags = Object.freeze([...headerTags, "artist_expansion_20261227"]);
  const additions = new Map(Object.entries({
    afrobeats: "1153773568 1618885906 1657746296 1680382114 1732115345 1780616852 1798849696 6794261140 6804720661 6819711991 6824502656 6828647583 6830738214 6832708971",
    blues: "1041495463 110823006 1305180791 1412836077 1420402962 1425125571 1434901404 1444025109 1508957630 1508959862 1568049938 1568063300 1568063488 1569167700 1579603405 1618033887 1625060596 1625140413 1817206079 186277634 190889552 259024971 342094445 352238846 3863469 523681893 616217945 714082961 739785155 74727378 75017924 76016733 76017386 77853408 913447761 990502684",
    country: "1125437188 1134807462 1228888143 1387597493 1434907599 1440486478 1440673045 1440756026 1440840853 1442453158 1443754193 1444030589 1444073565 1444120320 1445959943 170394204 192743989 201874023 206559394 254635131 254949633 258592089 258602272 258611339 268460075 277329292 283873694 284996928 305123992 313292952 332666539 403733333 425024190 6834539285 6840045952 714843200 724507730 73999740 740360680 771486892",
    dancehall: "1006910443 1268122836 1435788957 1489344164 150407158 1592715270 1718732370 1781740520 1798871167 1799654450 293436912 309102496 309304634 309416881 309510325 309510412 309510415 311269944 311293709 311429990 311501450 334742471 347271240 355225953 355934093 355934188 357542687 383394757 383518030 383532437 392587474 420816663 478037239 589671329 650902795 6806001335 6830839463 938430714",
    dub: "1498848732 1615653041 1640077896 1641518593 1647109542 1650268111 1675335577 1675538826 1681359380 1694792211 1706202928 1732210787 1745492122 1746609491 1747992759 1775435398 1785241296 1793846481 1802727652 1809242629 1813901209 1814902927 1815376139 1831561208 1838557946 1842956601 1867252801 1870295980 1887635875 1890614288 6774049535 6793714782 6812431919",
    folk: "1033661443 1641143175 204676870 215145180 64743714",
    forro: "1179554547 1297501804 1302071611 1443442726 1475506952 1484106177 1487975696 1496657902 1496695251 1543807112 1627564907 1723220330 1755761014 1756196441 254648802 495567702 653778391 666670902 6811089672 824083035 907536278 912028499 938979967 977467964 977676943 994013543",
    funk_soul: "1319614579 1333263148 1443529912 1443736846 1444017542 1444088502 1444167268 1444964531 1451875597 1642557342 1877985823 292707932 295509866 305236205 343403617 360737330 718431349",
    jazz: "1144224467 1244954285 1361173420 1436514098 1440941552 1442732217 1443073895 1443171157 1443313834 1443747546 1443877188 1443878571 1443911021 1444152900 1451766301 1755675331 204428299 256938987 304967324 3646792 463684473 536335907 555513803 625571382 679219886 752648853 806311234 806311933",
    metal: "1439725167 1440905969 1440916280 190255338 56584936",
    mpb: "1438296063 1442305016 1442407687 1442413872 1443371502 1621722261 1814712125 1841495675 1843462914 1846688378 1872077570 1880040971 1884670824 1886488612 1886543922 1891650666 1893187444 1893462251 281165358 495564409 662641646 6763367333 6767674389 6781851254 6798814894 6811084042 6813603226 6819338934 6828528997 6844188665",
    pop: "1031416179 1040171616 1061182684 1440807741 1440813456 1440849718 1732802340 1736426869 1738946972 1780516397",
    rap_brasileiro: "1162232683 1220978672 1227821859 1266755734 1442961555 1451086944 1461876644 1534592752 1607762567 1641313178 1655111088 1655907688 1746980756 1753134014 1754129573 1843675838 1882868637 1889650431 1892518025 392864631 517863220 6792147390 6794384387 6795560708 6808332888 6810711605 6828489651 6828598969 6828664910 6833592461 6836389349 6836914801 6842985543 911180177",
    reggae: "1879648642 1893777925 6763195878 6771861791 6776699534 6818267884",
    rnb: "1440635963 1440918199 1443842190 1481611171 1519111306 1612505893 1649703914 1690626806 1699705782 170318514 1704940117 1714330631 1735997149 1736178225 1815356734 1856319084 192999725 203304249 203772081 281619481 308870332 357934360 390307611 40284173 6829034216 6832698198",
    salsa: "1019817797 1443611920 1443632985 1443736368 1443885474 1444011481 1444053177 1444078764 1464284347 1465960883 1465967879 1483868277 14948214 1526732203 1582734926 159869333 169538465 1739138578 1794423894 1794890319 18848447 18848505 190036798 190529874 199145303 19923058 19923863 277836944 278800571 358329720 359704551 46467595 6817567776",
    samba: "1274097749 1372979630 1442634374 1567148338 1684839150 1702077282 305308206 545192546 723468053 957099816",
    sertanejo: "1783200421 1792007193 1795573464 1850779979 1861996521 1875073089 1880715607",
    soul: "1036247253 1105163891 111288282 1121671078 117495066 1237689396 1436069599 1442269002 1445286281 1455156393 1504417978 1523871770 1549956818 159293132 1621401196 193939941 220244614 267095963 278418278 278420050 278702072 298408171 301728703 354953340 387263574 388469085 400111527 400273991 400274101 40454692 407791737 423253908 423789385 423789464 424895363 424897541 425272942 70267001 721260690 954283886"
  }).map(([id, ids]) => [id, new Set(ids.split(" ").map(value => "apple_music:" + value))]));
  function recordingTags(style, recordingId) {
    return additions.get(style.id)?.has(recordingId) ? additionTags : style.requiredTags;
  }
  const style = (id, universe, labels, descriptions, aliases = [], release = "20261209") => ({
    id, universe, family: universe, webOnly: true,
    requiredTags: ["20261226", "20261227"].includes(release) ? headerTags : requiredTags,
    labels: { pt: labels[0], en: labels[1], es: labels[2] },
    descriptions: { pt: descriptions[0], en: descriptions[1], es: descriptions[2] },
    aliases, catalogPath: `data/${id.replaceAll("_", "-")}-genre-reviewed-${release}.json`
  });
  const group = (id, labels, styles) => ({ id, labels: { pt: labels[0], en: labels[1], es: labels[2] }, styles });
  const groups = [
    group("hip_hop_rap", ["Hip-Hop / Rap", "Hip-Hop / Rap", "Hip-Hop / Rap"], [
      style("hip_hop", "hip_hop_rap", ["Hip-Hop", "Hip-Hop", "Hip-Hop"], ["Rimas, beats e diferentes vozes do hip-hop.", "Rhymes, beats and different voices in hip-hop.", "Rimas, beats y distintas voces del hip-hop."], ["hip hop", "hiphop", "hip-hop", "rap"]),
      style("rap_brasileiro", "hip_hop_rap", ["Rap brasileiro", "Brazilian Rap", "Rap brasileño"], ["Rimas e beats de artistas do rap brasileiro.", "Rhymes and beats from Brazilian rap artists.", "Rimas y beats de artistas del rap brasileño."], ["rap nacional", "hip hop brasileiro", "brazilian rap"]),
      style("trap_brasileiro", "hip_hop_rap", ["Trap BR", "Brazilian Trap", "Trap brasileño"], ["Vozes da cena brasileira de trap, com graves 808 e rimas em português.", "Brazil’s trap scene, with 808 bass and rhymes in Portuguese.", "Voces del trap brasileño, con bajos 808 y rimas en portugués."], ["trap nacional", "trap brasileiro", "trap brasil", "trap br", "brazilian trap"], "20261221"),
      style("trap_rap", "hip_hop_rap", ["Trap internacional", "International Trap", "Trap internacional"], ["Trap do sul dos EUA e de outras cenas do rap internacional.", "Trap from the American South and other rap scenes around the world.", "Trap del sur de Estados Unidos y de otras escenas del rap internacional."], ["trap gringo", "trap americano", "trap dos eua", "trap internacional", "trap rap", "international trap", "american trap", "us trap"], "20261221"),
      style("west_coast_hip_hop", "hip_hop_rap", ["West Coast Hip-Hop", "West Coast Hip-Hop", "Hip-hop de la Costa Oeste"], ["Da Califórnia, linhas de baixo elásticas, sintetizadores e rimas cadenciadas.", "California rap with elastic bass lines, synths and laid-back flows.", "Rap de California con bajos elásticos, sintetizadores y rimas pausadas."], ["west coast rap", "west coast hip hop", "rap da costa oeste"], "20261217"),
      style("lofi_beats", "hip_hop_rap", ["Lo-Fi Beats", "Lo-Fi Beats", "Lo-Fi Beats"], ["Batidas de hip-hop com texturas suaves e ritmos tranquilos.", "Warm textures and laid-back hip-hop beats.", "Texturas suaves y ritmos tranquilos de hip-hop."], ["lofi", "lo fi beats", "lofi hip hop", "chillhop"], "20261226"),
      style("alternative_hip_hop", "hip_hop_rap", ["Hip-Hop alternativo", "Alternative Hip-Hop", "Hip-hop alternativo"], ["Samples inesperados e rimas que brincam com o ritmo do beat.", "Unexpected samples and flows that play against the beat.", "Samples inesperados y rimas que juegan con el ritmo."], ["rap alternativo", "alternative rap", "alt hip hop", "hip hop alternativo"], "20261217")
    ]),
    group("reggae_dub", ["Reggae / Dub / Ska", "Reggae / Dub / Ska", "Reggae / Dub / Ska"], [
      style("reggae", "reggae_dub", ["Reggae", "Reggae", "Reggae"], ["Explore diferentes vozes e caminhos do reggae.", "Explore different voices and directions in reggae.", "Explora distintas voces y caminos del reggae."]),
      style("roots_reggae", "reggae_dub", ["Roots Reggae", "Roots Reggae", "Roots Reggae"], ["Grooves de raiz e vozes marcantes do reggae.", "Roots grooves and distinctive reggae voices.", "Grooves de raíz y voces destacadas del reggae."], ["reggae roots", "roots"]),
      style("dub", "reggae_dub", ["Dub", "Dub", "Dub"], ["Baixos profundos, ecos e experimentação de estúdio.", "Deep bass, echoes and studio experimentation.", "Bajos profundos, ecos y experimentación de estudio."], ["reggae dub"]),
      style("dancehall", "reggae_dub", ["Dancehall", "Dancehall", "Dancehall"], ["Riddims e vozes voltados para a pista.", "Riddims and voices made for the dance floor.", "Riddims y voces para la pista de baile."]),
      style("ska", "reggae_dub", ["Ska", "Ska", "Ska"], ["Guitarras no contratempo e metais que puxam a dança.", "Offbeat guitar chops and danceable horn lines.", "Guitarras a contratiempo y metales que invitan a bailar."], ["ska jamaicano", "jamaican ska"], "20261217")
    ]),
    group("pop_soul", ["Pop / R&B / Soul / Funk", "Pop / R&B / Soul / Funk", "Pop / R&B / Soul / Funk"], [
      style("pop", "pop", ["Pop", "Pop", "Pop"], ["Melodias e refrões em diferentes caminhos do pop.", "Melodies and choruses across different shades of pop.", "Melodías y estribillos en distintos caminos del pop."]),
      style("rnb", "rnb_soul_funk", ["R&B", "R&B", "R&B"], ["Vozes expressivas, grooves e melodias de R&B.", "Expressive voices, grooves and R&B melodies.", "Voces expresivas, grooves y melodías de R&B."], ["r&b", "rhythm and blues", "r n b"]),
      style("soul", "rnb_soul_funk", ["Soul", "Soul", "Soul"], ["Interpretações vocais e grooves cheios de expressão.", "Expressive vocal performances and soulful grooves.", "Interpretaciones vocales y grooves llenos de expresión."]),
      style("funk_soul", "rnb_soul_funk", ["Funk / Soul", "Funk / Soul", "Funk / Soul"], ["Baixo, bateria e grooves do funk e soul.", "Bass, drums and grooves from funk and soul.", "Bajo, batería y grooves del funk y soul."], ["classic funk", "funk americano", "american funk"]),
      style("kpop", "pop", ["K-Pop", "K-Pop", "K-Pop"], ["Grupos e solistas do pop coreano, dos primeiros hits às novas gerações.", "Korean pop groups and soloists, from early hits to new generations.", "Grupos y solistas del pop coreano, desde los primeros éxitos hasta las nuevas generaciones."], ["k pop", "pop coreano", "korean pop"], "20261227"),
      style("indie_pop", "pop", ["Indie Pop", "Indie Pop", "Indie Pop"], ["Refrões pop entre guitarras leves e sintetizadores.", "Pop hooks with bright guitars and synths.", "Estribillos pop entre guitarras ligeras y sintetizadores."], ["pop indie", "indiepop"], "20261227"),
      style("neo_soul", "rnb_soul_funk", ["Neo Soul", "Neo Soul", "Neo Soul"], ["Vozes intimistas do R&B sobre acordes de jazz e batidas de hip-hop.", "Intimate R&B vocals over jazz chords and hip-hop beats.", "Voces íntimas de R&B sobre acordes de jazz y bases de hip-hop."], ["neo-soul", "neosoul"], "20261217")
    ]),
    group("jazz_blues", ["Jazz / Blues", "Jazz / Blues", "Jazz / Blues"], [
      style("jazz", "jazz_blues", ["Jazz", "Jazz", "Jazz"], ["Instrumentos, vozes e improvisação em diferentes formações.", "Instruments, voices and improvisation across different ensembles.", "Instrumentos, voces e improvisación en distintas formaciones."]),
      style("blues", "jazz_blues", ["Blues", "Blues", "Blues"], ["Guitarras, vozes e histórias do blues.", "Guitars, voices and stories from the blues.", "Guitarras, voces e historias del blues."]),
      style("bebop", "jazz_blues", ["Bebop", "Bebop", "Bebop"], ["Solos velozes e diálogos entre sopros, piano e bateria.", "Fast solos and interplay between horns, piano and drums.", "Solos veloces y diálogos entre vientos, piano y batería."], ["be bop", "be-bop"], "20261217"),
      style("electric_blues", "jazz_blues", ["Blues elétrico", "Electric Blues", "Blues eléctrico"], ["Guitarras amplificadas respondem à voz no balanço do blues.", "Amplified guitar answering the voice over a blues shuffle.", "Guitarras amplificadas que responden a la voz sobre el ritmo del blues."], ["blues eletrico", "electric blues", "blues electrico"], "20261217"),
      style("soul_jazz", "jazz_blues", ["Soul Jazz", "Soul Jazz", "Soul Jazz"], ["Improvisos de jazz com órgão, sopros e o balanço do soul.", "Jazz improvisation with organ, horns and a soulful groove.", "Improvisación de jazz con órgano, metales y el pulso del soul."], ["soul-jazz", "jazz soul"], "20261217"),
      style("jazz_vocal", "jazz_blues", ["Jazz vocal", "Vocal Jazz", "Jazz vocal"], ["A voz conduz a melodia e improvisa com os instrumentos.", "Singers lead the melody and improvise with the band.", "La voz lleva la melodía e improvisa con los instrumentos."], ["vocal jazz", "jazz cantado"], "20261217")
    ]),
    group("brazilian", ["Música brasileira", "Brazilian Music", "Música brasileña"], [
      style("indie_brasileiro", "brazilian", ["Indie brasileiro", "Brazilian Indie", "Indie brasileño"], ["Bandas e artistas da cena independente brasileira na seleção da Tratore.", "Brazilian independent acts selected by Tratore.", "Artistas independientes de Brasil en la selección de Tratore."], ["indie br", "indie nacional", "independente", "independent", "independiente"], "20261226"),
      style("rock_brasileiro", "brazilian", ["Rock brasileiro", "Brazilian Rock", "Rock brasileño"], ["Rock nacional da cena independente aos destaques dos anos 2010.", "Brazilian rock from independent releases to the highlights of the 2010s.", "Rock de Brasil desde lanzamientos independientes hasta clásicos de los años 2010."], ["rock br", "rock nacional", "rock independente"], "20261226"),
      style("mpb", "brazilian", ["MPB", "MPB", "MPB"], ["Canções e diferentes vozes da música popular brasileira.", "Songs and different voices in Brazilian popular music.", "Canciones y distintas voces de la música popular brasileña."], ["musica popular brasileira", "brazilian popular music"]),
      style("samba", "brazilian", ["Samba", "Samba", "Samba"], ["Percussão, canto e balanço do samba.", "Percussion, singing and the swing of samba.", "Percusión, canto y el ritmo del samba."]),
      style("bossa_nova", "brazilian", ["Bossa Nova", "Bossa Nova", "Bossa Nova"], ["Violões, melodias e harmonias da bossa nova.", "Guitars, melodies and harmonies of bossa nova.", "Guitarras, melodías y armonías de la bossa nova."], ["bossa"]),
      style("forro", "brazilian", ["Forró", "Forró", "Forró"], ["Sanfona, canto e ritmos do forró.", "Accordion, singing and rhythms of forró.", "Acordeón, canto y ritmos del forró."], ["forró", "forro brasileiro"]),
      style("sertanejo", "brazilian", ["Sertanejo", "Sertanejo", "Sertanejo"], ["Vozes e canções em diferentes caminhos do sertanejo.", "Voices and songs across different shades of sertanejo.", "Voces y canciones en distintos caminos del sertanejo."]),
      style("pagode", "brazilian", ["Pagode", "Pagode", "Pagode"], ["Cavaquinho, tantã e refrões para cantar em roda.", "Cavaquinho, tantã drums and singalong choruses from Brazil.", "Cavaquinho, tantán y estribillos para cantar en rueda."], ["pagode brasileiro", "pagode romântico"], "20261217")
    ]),
    group("latin_caribbean", ["Latina / Caribe", "Latin / Caribbean", "Latina / Caribe"], [
      style("reggaeton", "latin_caribbean", ["Reggaeton", "Reggaeton", "Reggaetón"], ["Batidas e vozes do reggaeton.", "Beats and voices from reggaeton.", "Ritmos y voces del reggaetón."], ["reggaetón"]),
      style("bachata", "latin_caribbean", ["Bachata", "Bachata", "Bachata"], ["Guitarras melódicas, bongô e güira no balanço da bachata.", "Melodic guitars, bongos and güira in a bachata groove.", "Guitarras melódicas, bongó y güira al ritmo de la bachata."], ["bachata dominicana"], "20261227"),
      style("cumbia", "latin_caribbean", ["Cúmbia", "Cumbia", "Cumbia"], ["Da cúmbia colombiana às suas vertentes pela América Latina.", "Colombian cumbia and its Latin American variations.", "De la cumbia colombiana a sus variantes latinoamericanas."], ["cumbia colombiana", "cúmbia"], "20261227"),
      style("salsa", "latin_caribbean", ["Salsa", "Salsa", "Salsa"], ["Percussão, metais e vozes da salsa.", "Percussion, brass and voices of salsa.", "Percusión, metales y voces de la salsa."])
    ]),
    group("folk_country_traditional", ["Folk / Country", "Folk / Country", "Folk / Country"], [
      style("indie_folk", "folk_country_traditional", ["Indie Folk", "Indie Folk", "Indie Folk"], ["Vozes próximas e arranjos acústicos do folk contemporâneo.", "Intimate voices and acoustic arrangements from contemporary folk.", "Voces cercanas y arreglos acústicos del folk contemporáneo."], ["folk indie", "indie acustico"], "20261226"),
      style("folk", "folk_country_traditional", ["Folk", "Folk", "Folk"], ["Histórias, vozes e instrumentos acústicos.", "Stories, voices and acoustic instruments.", "Historias, voces e instrumentos acústicos."]),
      style("country", "folk_country_traditional", ["Country", "Country", "Country"], ["Canções e diferentes vozes do country.", "Songs and different voices in country music.", "Canciones y distintas voces del country."]),
      style("folk_rock", "folk_country_traditional", ["Folk Rock", "Folk Rock", "Folk Rock"], ["Histórias cantadas ao violão com a energia de uma banda de rock.", "Acoustic storytelling backed by the energy of a rock band.", "Historias en guitarra acústica con la energía de una banda de rock."], ["folk-rock", "rock folk"], "20261217")
    ]),
    group("african_global", ["Afrobeats / Amapiano", "Afrobeats / Amapiano", "Afrobeats / Amapiano"], [
      style("amapiano", "african_global", ["Amapiano", "Amapiano", "Amapiano"], ["Piano, percussão e graves de log drum da cena sul-africana.", "Piano, percussion and deep log drums from South Africa.", "Piano, percusión y graves de log drum de la escena sudafricana."], ["ama piano"], "20261227"),
      style("afrobeats", "african_global", ["Afrobeats / Amapiano", "Afrobeats / Amapiano", "Afrobeats / Amapiano"], ["Grooves, melodias e vozes do afrobeats.", "Grooves, melodies and voices in afrobeats.", "Grooves, melodías y voces del afrobeats."])
    ]),
    group("metal", ["Metal / Pop Punk", "Metal / Pop Punk", "Metal / Pop Punk"], [
      style("metal", "rock_metal", ["Metal", "Metal", "Metal"], ["Riffs, bateria e diferentes vozes do metal.", "Riffs, drums and different voices in metal.", "Riffs, batería y distintas voces del metal."]),
      style("black_metal", "rock_metal", ["Black Metal", "Black Metal", "Black Metal"], ["Guitarras em tremolo e vozes rasgadas, do som cru ao sinfônico.", "Tremolo guitars and harsh vocals, from raw to symphonic.", "Guitarras en trémolo y voces rasgadas, del sonido crudo al sinfónico."], ["blackmetal", "black metal sinfônico"], "20261227"),
      style("death_metal", "rock_metal", ["Death Metal", "Death Metal", "Death Metal"], ["Riffs densos, vocais guturais e bateria veloz.", "Dense riffs, guttural vocals and rapid drums.", "Riffs densos, voces guturales y batería veloz."], ["deathmetal"], "20261227"),
      style("thrash_metal", "rock_metal", ["Thrash Metal", "Thrash Metal", "Thrash Metal"], ["Riffs cortantes, palhetadas rápidas e bateria pesada.", "Cutting riffs, rapid picking and hard-driving drums.", "Riffs afilados, guitarras veloces y batería contundente."], ["thrash"], "20261217"),
      style("pop_punk", "rock_metal", ["Pop Punk", "Pop Punk", "Pop Punk"], ["Guitarras rápidas do punk e refrões melódicos do pop.", "Fast punk guitars with melodic pop hooks.", "Guitarras rápidas del punk con estribillos melódicos de pop."], ["pop-punk", "punk pop"], "20261217")
    ]),
    group("classical", ["Clássica", "Classical", "Clásica"], [
      style("classical", "classical", ["Música clássica", "Classical Music", "Música clásica"], ["Obras e interpretações para instrumentos, vozes e orquestra.", "Works and performances for instruments, voices and orchestra.", "Obras e interpretaciones para instrumentos, voces y orquesta."], ["classica", "clássica", "clasica", "clásica", "erudita"])
    ])
  ];
  // Musical relatives for the open deck and for opt-in continuation.
  // Keep unrelated styles apart even when both have unknown tempo.
  const related = {
    indie_brasileiro: ["rock_brasileiro", "indie_rock", "mpb", "indie_folk"],
    rock_brasileiro: ["indie_brasileiro", "alternative_rock", "rock"],
    indie_folk: ["folk", "folk_rock", "indie_brasileiro", "indie_rock"],
    lofi_beats: ["trip_hop", "alternative_hip_hop", "chillout"],
    hip_hop: ["alternative_hip_hop", "west_coast_hip_hop", "rap_brasileiro", "trap_rap"],
    rap_brasileiro: ["hip_hop", "trap_brasileiro", "alternative_hip_hop", "west_coast_hip_hop"],
    trap_brasileiro: ["trap_rap", "rap_brasileiro", "hip_hop"],
    trap_rap: ["trap_brasileiro", "hip_hop", "west_coast_hip_hop"],
    alternative_hip_hop: ["hip_hop", "lofi_beats", "rap_brasileiro", "neo_soul", "trip_hop", "west_coast_hip_hop"],
    west_coast_hip_hop: ["hip_hop", "alternative_hip_hop", "funk_soul", "rap_brasileiro"],
    reggae: ["roots_reggae", "ska", "dub", "dancehall"],
    roots_reggae: ["reggae", "dub", "ska"],
    ska: ["reggae", "roots_reggae", "dancehall"],
    dub: ["roots_reggae", "reggae", "dub_techno", "ambient_dub"],
    dancehall: ["reggae", "reggaeton", "ska"],
    amapiano: ["afrobeats", "afro_house", "organic_house"],
    afrobeats: ["amapiano", "afro_house", "dancehall"],
    bachata: ["salsa", "cumbia", "reggaeton"],
    cumbia: ["salsa", "bachata", "reggaeton"],
    salsa: ["cumbia", "bachata", "reggaeton"],
    reggaeton: ["dancehall", "bachata", "cumbia"],
    black_metal: ["death_metal", "thrash_metal", "metal"],
    death_metal: ["thrash_metal", "black_metal", "metal"],
    kpop: ["pop", "electronic_dance_pop", "rnb"],
    indie_pop: ["indie_rock", "pop", "indie_brasileiro", "indie_folk"],
    pop: ["indie_pop", "kpop", "rnb", "neo_soul", "electronic_dance_pop"],
    neo_soul: ["soul", "rnb", "soul_jazz", "funk_soul", "alternative_hip_hop"],
    soul: ["neo_soul", "funk_soul", "rnb", "soul_jazz"],
    rnb: ["neo_soul", "soul", "pop"],
    funk_soul: ["soul", "neo_soul", "soul_jazz"],
    jazz: ["bebop", "jazz_vocal", "soul_jazz"],
    bebop: ["jazz", "soul_jazz", "jazz_vocal"],
    jazz_vocal: ["jazz", "bossa_nova", "soul_jazz"],
    soul_jazz: ["jazz", "neo_soul", "bebop", "funk_soul"],
    blues: ["electric_blues", "soul", "jazz"],
    electric_blues: ["blues", "classic_rock", "soul_jazz"],
    mpb: ["bossa_nova", "indie_brasileiro", "samba", "pagode"],
    samba: ["pagode", "mpb", "bossa_nova"],
    pagode: ["samba", "mpb", "bossa_nova"],
    bossa_nova: ["mpb", "samba", "jazz_vocal", "jazz"],
    sertanejo: ["forro", "country"],
    forro: ["sertanejo", "mpb"],
    folk: ["indie_folk", "folk_rock", "country"],
    country: ["folk", "folk_rock"],
    folk_rock: ["folk", "classic_rock", "indie_rock", "country"],
    metal: ["thrash_metal", "hard_rock", "death_metal", "black_metal"],
    thrash_metal: ["metal", "death_metal", "black_metal", "hard_rock", "punk"],
    pop_punk: ["punk", "alternative_rock", "indie_rock"],
    punk: ["pop_punk", "post_punk", "alternative_rock"],
    rock: ["classic_rock", "rock_brasileiro", "alternative_rock", "hard_rock", "indie_rock"],
    alternative_rock: ["indie_rock", "grunge", "rock", "pop_punk"],
    indie_rock: ["alternative_rock", "indie_brasileiro", "indie_folk", "folk_rock", "shoegaze"],
    classic_rock: ["rock", "hard_rock", "folk_rock", "electric_blues"],
    hard_rock: ["classic_rock", "metal", "grunge", "thrash_metal"],
    grunge: ["alternative_rock", "hard_rock", "punk"],
    shoegaze: ["indie_rock", "alternative_rock", "post_punk"],
    psychedelic_rock: ["classic_rock", "indie_rock", "folk_rock"],
    post_punk: ["new_wave", "punk", "darkwave"],
    new_wave: ["post_punk", "synthwave", "darkwave"]
  };
  const freeze = value => {
    Object.values(value).forEach(child => { if (child && typeof child === "object") freeze(child); });
    return Object.freeze(value);
  };
  return freeze({ version: "20261227scenes70", source: "web_genres_reviewed_20261209", requiredTags, recordingTags, groups, related });
});

;
/* catalog-runtime.min */
!function(e){"use strict";const t="data/runtime-catalog-v1",r="20261228adapt84";let n=null,o=null;const a=new Map;function c(e=""){return String(e||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")}async function l(e){const t=e.includes("?")?"&":"?",n="function"==typeof AbortController?new AbortController:null,o=n&&setTimeout(()=>n.abort(),6e3);try{const o=await fetch(`${e}${t}v=${r}`,{cache:"force-cache",signal:n?.signal});if(!o.ok)throw new Error(`runtime_catalog_${o.status}`);return await o.json()}finally{n&&clearTimeout(o)}}function i(){return n||(n=l(`${t}/manifest.json`).catch(e=>{throw n=null,e})),n}e.SonicCatalogRuntime=Object.freeze({version:r,normalizeStyle:c,loadCore:function(){return o||(o=i().then(e=>l(`${t}/${e.core||"core.json"}`)).then(e=>{if(!Array.isArray(e)||!e.length)throw new Error("runtime_catalog_empty_core");return e}).catch(e=>{throw o=null,e})),o},loadStyle:function(e=""){const r=c(e);if(!r)return Promise.resolve([]);if(!a.has(r)){const e=i().then(e=>{const n=e?.styles?.[r];return n?l(`${t}/${n}`):[]}).then(e=>(Array.isArray(e)&&e.length||a.delete(r),Array.isArray(e)?e:[])).catch(e=>{throw a.delete(r),e});a.set(r,e)}return a.get(r)}})}(window);

;
/* daily-djs */
/* Daily DJ curation. Pure, deterministic logic shared by the UI and tests.
 * This module is not a payment/entitlement boundary. See docs/premium-daily-djs.md.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SonicDailyDjs = api;
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";
  const HISTORY_LIMIT = 30;
  const FEEDBACK_LIMIT = 600;
  const text = (value, limit = 240) => typeof value === "string" ? value.trim().slice(0, limit) : "";
  const normalize = (value) => text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  function hash(value) {
    let result = 2166136261;
    for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
    return result >>> 0;
  }

  function dayKey(now = new Date()) {
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid daily selection date");
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function safeSetUrl(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      if (host === "youtube.com" && url.pathname === "/watch" && /^[\w-]{11}$/.test(url.searchParams.get("v") || "")) {
        return `https://www.youtube.com/watch?v=${url.searchParams.get("v")}`;
      }
      if (host === "youtu.be" && /^\/[\w-]{11}$/.test(url.pathname)) return `https://www.youtube.com/watch?v=${url.pathname.slice(1)}`;
      if (host === "soundcloud.com" && /^\/[^/]+\/[^/]+\/?$/.test(url.pathname) && !/^\/(search|discover|you|stream)\//.test(url.pathname)) {
        return `https://soundcloud.com${url.pathname}`;
      }
    } catch (_) { /* A search page or unsafe URL is not a playable set. */ }
    return "";
  }

  function cleanItem(value) {
    if (!value || typeof value !== "object") return null;
    // A video headline or full album is not an identified DJ/set pairing.
    if (/\bmix\s*[●|]|\b(?:live|dj|full)\s+set\b|https?:\/\//i.test(text(value.artist))
      || /\b(?:full album|complete album|album completo|compilation)\b/i.test(text(value.title))) return null;
    const item = {
      key: text(value.key, 300), artist: text(value.artist), artistKey: normalize(value.artist),
      title: text(value.title), url: safeSetUrl(value.url), style: text(value.style, 80),
      styleLabel: text(value.styleLabel, 120), family: text(value.family, 80),
      platform: text(value.platform, 40), kind: ["fit", "explore", "starter", "refresh"].includes(value.kind) ? value.kind : "starter",
      reason: ["preference", "likes", "explore", "starter", "refresh"].includes(value.reason) ? value.reason : "starter"
    };
    return item.key && item.artistKey && item.title && item.url && item.style ? item : null;
  }

  function createState(raw, seed = "sonic") {
    const input = raw && typeof raw === "object" && raw.version === 1 ? raw : {};
    const history = [];
    const seenDays = new Set();
    for (const entry of Array.isArray(input.history) ? input.history : []) {
      if (!entry || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date || "") || seenDays.has(entry.date)) continue;
      const parsedDate = new Date(`${entry.date}T12:00:00`);
      if (!Number.isFinite(parsedDate.getTime()) || dayKey(parsedDate) !== entry.date) continue;
      const artists = new Set();
      const items = (Array.isArray(entry.items) ? entry.items : []).map(cleanItem).filter((item) => {
        if (!item || artists.has(item.artistKey)) return false;
        artists.add(item.artistKey);
        return true;
      }).slice(0, 3);
      if (!items.length) continue;
      history.push({ date: entry.date, items });
      seenDays.add(entry.date);
    }
    const feedback = [];
    const seenArtists = new Set();
    for (const entry of Array.isArray(input.feedback) ? input.feedback : []) {
      const artistKey = normalize(entry?.artistKey);
      if (!artistKey || seenArtists.has(artistKey) || !["like", "known", "pass"].includes(entry?.action)) continue;
      seenArtists.add(artistKey);
      feedback.push({ artistKey, style: text(entry.style, 80), family: text(entry.family, 80), action: entry.action });
    }
    return {
      version: 1, seed: text(input.seed, 100) || text(seed, 100) || "sonic",
      preferences: Array.from(new Set((Array.isArray(input.preferences) ? input.preferences : []).map((value) => text(value, 80)).filter(Boolean))).slice(0, 3),
      history: history.sort((a, b) => b.date.localeCompare(a.date)).slice(0, HISTORY_LIMIT),
      feedback: feedback.slice(0, FEEDBACK_LIMIT)
    };
  }

  function recordFeedback(state, item, action) {
    if (!["like", "known", "pass"].includes(action)) return state;
    const artistKey = normalize(item.artist);
    if (!artistKey) return state;
    const prior = state.feedback.find((entry) => entry.artistKey === artistKey);
    const feedback = state.feedback.filter((entry) => entry.artistKey !== artistKey);
    if (prior?.action !== action) feedback.unshift({ artistKey, style: item.style, family: item.family, action });
    return { ...state, feedback: feedback.slice(0, FEEDBACK_LIMIT) };
  }

  function selectDaily({ catalog = [], state: raw, signals = {}, now = new Date() }) {
    const state = createState(raw);
    const date = dayKey(now);
    const existing = state.history.find((entry) => entry.date === date);
    if (existing) return { state, selection: existing, cached: true };

    const blocked = new Set((signals.blockedArtists || []).map(normalize));
    const known = new Set((signals.knownArtists || []).map(normalize));
    const weights = new Map();
    const bump = (style, value) => { if (style) weights.set(style, (weights.get(style) || 0) + value); };
    for (const style of signals.likedStyles || []) bump(style, 1);
    for (const entry of state.feedback) {
      if (entry.action === "like") bump(entry.style, 4);
      if (entry.action === "known" || entry.action === "like") known.add(entry.artistKey);
      if (entry.action === "pass") { blocked.add(entry.artistKey); bump(entry.style, -2); }
    }
    const preferences = new Set(state.preferences);
    const families = new Set();
    const sets = new Set();
    const candidates = catalog.map(cleanItem).filter((item) => {
      if (!item || blocked.has(item.artistKey) || known.has(item.artistKey) || sets.has(item.url)) return false;
      sets.add(item.url);
      return true;
    });
    candidates.forEach((item) => {
      if (preferences.has(item.style) || (weights.get(item.style) || 0) > 0) families.add(item.family);
    });
    const recent = new Map();
    state.history.filter((entry) => entry.date < date).forEach((entry, index) => {
      for (const item of entry.items) if (!recent.has(item.artistKey)) recent.set(item.artistKey, index);
    });
    const score = (item) => (preferences.has(item.style) ? 100 : 0)
      + Math.max(-20, Math.min(40, (weights.get(item.style) || 0) * 4))
      + (families.has(item.family) ? 8 : 0);
    const tie = (item) => hash(`${state.seed}:${date}:${item.key}`) / 4294967296;
    const order = (a, b) => score(b) - score(a) || tie(b) - tie(a) || a.key.localeCompare(b.key);
    const picked = [];
    const pick = (explore) => {
      let pool = candidates.filter((item) => !picked.some((entry) => entry.artistKey === item.artistKey));
      const fresh = pool.filter((item) => !recent.has(item.artistKey));
      if (fresh.length) pool = fresh;
      else if (pool.length) {
        // When a small catalog is exhausted, revisit the least recently shown DJ.
        const oldest = Math.max(...pool.map((item) => recent.get(item.artistKey) ?? -1));
        pool = pool.filter((item) => (recent.get(item.artistKey) ?? -1) === oldest);
      }
      if (explore && picked.length) {
        const different = pool.filter((item) => !picked.some((entry) => entry.style === item.style) && !preferences.has(item.style));
        if (different.length) pool = different;
      }
      pool.sort(order);
      const item = pool[0];
      if (!item) return;
      const revisited = recent.has(item.artistKey);
      const exploration = explore && !preferences.has(item.style) && !picked.some((entry) => entry.style === item.style);
      const reason = revisited ? "refresh" : exploration ? "explore" : preferences.has(item.style) ? "preference" : (weights.get(item.style) || 0) > 0 ? "likes" : "starter";
      picked.push({ ...item, kind: revisited ? "refresh" : exploration ? "explore" : ["preference", "likes"].includes(reason) ? "fit" : "starter", reason });
    };
    pick(false);
    pick(false);
    pick(true);
    const selection = { date, items: picked };
    // Do not cache an empty result: a temporarily unavailable catalog can recover.
    if (picked.length) state.history = [selection, ...state.history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, HISTORY_LIMIT);
    return { state, selection, cached: false };
  }

  return Object.freeze({ HISTORY_LIMIT, FEEDBACK_LIMIT, normalize, hash, dayKey, safeSetUrl, createState, recordFeedback, selectDaily });
});

;
/* daily-djs-ui */
(function (root) {
  "use strict";
  const COPY = {
    pt: {
      title: "Recomendação Premium", kicker: "SEU RADAR DIÁRIO", intro: "Seu próximo DJ favorito começa aqui.",
      description: "Uma seleção diária de até 3 DJs: perto do seu gosto, com espaço para descobrir algo novo.",
      premium: "Premium ativo", preview: "Prévia local · sem cobrança", unavailable: "Em preparação · assinaturas indisponíveis",
      memberNote: "Seu plano Premium foi verificado. Esta seleção usa seus sinais para orientar os próximos dias.",
      accessNote: "Esta é uma versão de desenvolvimento. Nenhuma assinatura ou cobrança foi ativada.",
      lockedNote: "O pacote ainda não está à venda. A descoberta manual de DJs continua gratuita, logo abaixo.",
      open: "Experimentar a seleção diária", close: "Recolher seleção", today: "Hoje", history: "Histórico",
      preferences: "Seu ponto de partida", preferencesHint: "Escolha até dois estilos. Suas curtidas também ajudam a orientar os próximos dias.",
      primary: "Estilo principal", secondary: "Outro estilo (opcional)", learn: "Aprender com minhas curtidas", none: "Sem segundo estilo",
      generate: "Criar seleção de hoje", save: "Salvar preferências", adjust: "Ajustar preferências",
      saved: "Preferências salvas. A seleção de hoje permanece; o ajuste vale para os próximos dias.",
      local: "Histórico neste aparelho e neste perfil. A seleção se renova ao abrir o app em um novo dia, no horário local.",
      empty: "Nenhum set disponível para esta seleção. Tente novamente mais tarde ou use a descoberta manual abaixo.",
      retry: "Tentar novamente", partial: "Hoje encontramos {count} DJ(s) disponíveis. Não completamos a lista com repetições.",
      historyEmpty: "Suas próximas visitas vão preencher este histórico. Guardamos as últimas 30 seleções abertas.",
      fit: "NO SEU RADAR", explore: "PARA EXPLORAR", starter: "PRIMEIROS SINAIS", refresh: "PARA REVISITAR",
      preferenceReason: "Você escolheu {style}. Este set segue essa direção.", likesReason: "Suas curtidas apontam para {style}. Este set explora esse caminho.",
      exploreReason: "Uma outra direção: {style}, para ampliar sua descoberta de hoje.", starterReason: "Um ponto de partida em {style}. Sua avaliação ajuda a personalizar os próximos dias.",
      refreshReason: "Você já viu este DJ. Como as opções inéditas diminuíram, trouxemos uma oportunidade de revisitar.",
      listen: "Ouvir set", source: "Ver na fonte", like: "Curti", known: "Já conheço", pass: "Não combina", feedback: "Avaliar {artist}",
      feedbackSaved: "Avaliação salva para as próximas seleções.", feedbackRemoved: "Avaliação removida.",
      likeLimit: "Não foi possível registrar esta curtida agora. Tente novamente.",
      unavailableSet: "Este set não está disponível no player agora. Você pode conferir o link da fonte.",
      storageError: "Não foi possível salvar neste navegador. Sua seleção funciona nesta sessão, mas pode não ser mantida ao sair.",
      reminder: "Curadoria no seu tempo", reminderHint: "Receba um aviso para abrir a seleção do dia, no horário que você escolher. A permissão só é pedida depois do seu toque.",
      time: "Horário local", enable: "Ativar lembrete", disable: "Desativar lembrete", reminderOn: "Lembrete diário ativo às {time} neste aparelho.",
      reminderOff: "Lembrete desativado.", reminderUnsupported: "Avisos com o app fechado estão disponíveis no app para iPhone. No navegador, a seleção se atualiza quando você volta.",
      reminderDenied: "Notificações não autorizadas. Você pode permitir nas configurações do iPhone.", reminderError: "Não foi possível alterar o lembrete. Tente novamente.",
      working: "Salvando…", next: "Amanhã tem uma nova seleção.", summary: "{count} DJs · {date}"
    },
    en: {
      title: "Premium Recommendations", kicker: "YOUR DAILY RADAR", intro: "Your next favorite DJ starts here.",
      description: "A daily selection of up to 3 DJs: close to your taste, with room to discover something new.",
      premium: "Premium active", preview: "Local preview · no charge", unavailable: "In development · subscriptions unavailable",
      memberNote: "Your Premium plan was verified. This selection uses your signals to shape the next days.",
      accessNote: "This is a development version. No subscription or payment has been activated.", lockedNote: "This package is not on sale yet. Manual DJ discovery stays free below.",
      open: "Try the daily selection", close: "Collapse selection", today: "Today", history: "History", preferences: "Your starting point",
      preferencesHint: "Choose up to two styles. Your likes also help shape the next days.", primary: "Main style", secondary: "Another style (optional)",
      learn: "Learn from my likes", none: "No second style", generate: "Create today's selection", save: "Save preferences", adjust: "Adjust preferences",
      saved: "Preferences saved. Today's selection stays the same; changes apply to the next days.", local: "History stays on this device and profile. A new selection is prepared when you open the app on a new day, in local time.",
      empty: "No sets are available for this selection. Try again later or use manual discovery below.", retry: "Try again",
      partial: "We found {count} available DJ(s) today. We do not fill the list with duplicates.", historyEmpty: "Future visits will fill this history. We keep your last 30 opened daily selections.",
      fit: "ON YOUR RADAR", explore: "TO EXPLORE", starter: "FIRST SIGNALS", refresh: "TO REVISIT",
      preferenceReason: "You chose {style}. This set follows that direction.", likesReason: "Your likes point toward {style}. This set explores that path.",
      exploreReason: "Another direction: {style}, to widen today's discovery.", starterReason: "A starting point in {style}. Your feedback helps personalize future days.",
      refreshReason: "You have seen this DJ before. With fewer unseen options left, here is a chance to revisit.",
      listen: "Listen to set", source: "View source", like: "Like", known: "Already know", pass: "Not for me", feedback: "Rate {artist}",
      feedbackSaved: "Feedback saved for future selections.", feedbackRemoved: "Feedback removed.", unavailableSet: "This set is not available in the player right now. You can check its source link.",
      likeLimit: "This like could not be saved right now. Please try again.",
      storageError: "Could not save in this browser. Your selection works this session but may not persist after leaving.",
      reminder: "Curation on your time", reminderHint: "Get an alert to open the daily selection at your chosen time. Permission is only requested after your tap.",
      time: "Local time", enable: "Enable reminder", disable: "Disable reminder", reminderOn: "Daily reminder enabled at {time} on this device.", reminderOff: "Reminder disabled.",
      reminderUnsupported: "Alerts while the app is closed are available in the iPhone app. In the browser, your selection updates when you return.",
      reminderDenied: "Notifications were not allowed. You can enable them in iPhone settings.", reminderError: "Could not change the reminder. Please try again.",
      working: "Saving…", next: "A new selection awaits tomorrow.", summary: "{count} DJs · {date}"
    },
    es: {
      title: "Recomendación Premium", kicker: "TU RADAR DIARIO", intro: "Tu próximo DJ favorito empieza aquí.",
      description: "Una selección diaria de hasta 3 DJs: cerca de tus gustos, con espacio para descubrir algo nuevo.",
      premium: "Premium activo", preview: "Vista previa local · sin cobro", unavailable: "En preparación · suscripciones no disponibles",
      memberNote: "Tu plan Premium fue verificado. Esta selección usa tus señales para orientar los próximos días.",
      accessNote: "Esta es una versión de desarrollo. No se activó ninguna suscripción ni cobro.", lockedNote: "El paquete aún no está a la venta. El descubrimiento manual de DJs sigue gratis abajo.",
      open: "Probar la selección diaria", close: "Ocultar selección", today: "Hoy", history: "Historial", preferences: "Tu punto de partida",
      preferencesHint: "Elige hasta dos estilos. Tus favoritos también orientan los próximos días.", primary: "Estilo principal", secondary: "Otro estilo (opcional)",
      learn: "Aprender de mis favoritos", none: "Sin segundo estilo", generate: "Crear la selección de hoy", save: "Guardar preferencias", adjust: "Ajustar preferencias",
      saved: "Preferencias guardadas. La selección de hoy no cambia; el ajuste se aplica en los próximos días.", local: "Historial en este dispositivo y perfil. La selección se renueva al abrir la app en un nuevo día, en horario local.",
      empty: "No hay sets disponibles para esta selección. Intenta más tarde o usa el descubrimiento manual abajo.", retry: "Reintentar",
      partial: "Hoy encontramos {count} DJ(s) disponibles. No completamos la lista con repeticiones.", historyEmpty: "Tus próximas visitas llenarán este historial. Guardamos las últimas 30 selecciones diarias abiertas.",
      fit: "EN TU RADAR", explore: "PARA EXPLORAR", starter: "PRIMERAS SEÑALES", refresh: "PARA REVISITAR",
      preferenceReason: "Elegiste {style}. Este set sigue esa dirección.", likesReason: "Tus favoritos apuntan a {style}. Este set explora ese camino.",
      exploreReason: "Otra dirección: {style}, para ampliar el descubrimiento de hoy.", starterReason: "Un punto de partida en {style}. Tu evaluación ayuda a personalizar los próximos días.",
      refreshReason: "Ya viste este DJ. Como quedan menos opciones nuevas, te damos una oportunidad de revisitar.",
      listen: "Escuchar set", source: "Ver fuente", like: "Me gusta", known: "Ya conozco", pass: "No va conmigo", feedback: "Evaluar {artist}",
      feedbackSaved: "Evaluación guardada para próximas selecciones.", feedbackRemoved: "Evaluación eliminada.", unavailableSet: "Este set no está disponible en el reproductor ahora. Puedes consultar el enlace de la fuente.",
      likeLimit: "No se pudo guardar este Me gusta ahora. Inténtalo de nuevo.",
      storageError: "No se pudo guardar en este navegador. La selección funciona en esta sesión, pero puede perderse al salir.",
      reminder: "Curaduría a tu tiempo", reminderHint: "Recibe un aviso para abrir la selección diaria a la hora que elijas. El permiso solo se solicita después de tu toque.",
      time: "Hora local", enable: "Activar recordatorio", disable: "Desactivar recordatorio", reminderOn: "Recordatorio diario activo a las {time} en este dispositivo.", reminderOff: "Recordatorio desactivado.",
      reminderUnsupported: "Los avisos con la app cerrada están disponibles en la app para iPhone. En el navegador, la selección se actualiza cuando vuelves.",
      reminderDenied: "Notificaciones no autorizadas. Puedes permitirlas en los ajustes del iPhone.", reminderError: "No se pudo cambiar el recordatorio. Inténtalo de nuevo.",
      working: "Guardando…", next: "Mañana hay una nueva selección.", summary: "{count} DJs · {date}"
    }
  };

  function create(options) {
    const core = root.SonicDailyDjs;
    const host = options.root;
    if (!core || !host) return null;
    let identity = "", storageKey = "", state, opened = false, view = "today", storageFailed = false;
    let access = "unavailable", reminder = null, busy = false;
    const message = (key, vars = {}) => {
      const lang = options.getLanguage();
      let result = (COPY[lang] || COPY.en)[key] || key;
      Object.entries(vars).forEach(([name, value]) => { result = result.replaceAll(`{${name}}`, String(value)); });
      return result;
    };
    function element(tag, className, content) {
      const el = document.createElement(tag);
      if (className) el.className = className;
      if (content !== undefined) el.textContent = content;
      return el;
    }
    function button(label, action, className = "") {
      const el = element("button", className, label);
      el.type = "button";
      el.dataset.dailyAction = action;
      return el;
    }
    function announce(key, vars = {}) {
      const status = host.querySelector(".daily-dj-status");
      if (status) status.textContent = message(key, vars);
    }
    function save() {
      if (!storageKey) return;
      try { root.localStorage.setItem(storageKey, JSON.stringify(state)); storageFailed = false; }
      catch (_) { storageFailed = true; }
    }
    function syncIdentity() {
      const next = options.getIdentity();
      if (identity === next && state) return false;
      identity = next;
      storageKey = options.getStorageKey();
      let stored = null;
      storageFailed = false;
      try {
        const raw = storageKey ? root.localStorage.getItem(storageKey) : null;
        if (raw && raw.length < 1000000) stored = JSON.parse(raw);
      } catch (_) { storageFailed = true; }
      state = core.createState(stored, root.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
      opened = false;
      view = "today";
      return true;
    }
    function generate() {
      const result = core.selectDaily({ catalog: options.getCatalog(), state, signals: options.getSignals() });
      state = result.state;
      save();
      return result.selection;
    }
    function formatDate(date) {
      const [year, month, day] = date.split("-").map(Number);
      return new Intl.DateTimeFormat({ pt: "pt-BR", es: "es", en: "en" }[options.getLanguage()] || "en", { day: "numeric", month: "long" }).format(new Date(year, month - 1, day, 12));
    }
    function preferencesForm(hasToday) {
      const form = element("form", "daily-dj-preferences");
      form.dataset.dailyForm = "preferences";
      const fieldset = element("fieldset");
      fieldset.append(element("legend", "", message("preferences")), element("p", "daily-dj-muted", message("preferencesHint")));
      const fields = element("div", "daily-dj-fields");
      const styles = new Map(options.getCatalog().map((item) => [item.style, item.styleLabel]));
      state.preferences.forEach((style) => { if (!styles.has(style)) styles.set(style, style); });
      for (let index = 0; index < 2; index += 1) {
        const label = element("label", "", message(index ? "secondary" : "primary"));
        const select = element("select");
        select.name = `style${index}`;
        const empty = element("option", "", message(index ? "none" : "learn"));
        empty.value = "";
        select.append(empty);
        [...styles].sort((a, b) => a[1].localeCompare(b[1])).forEach(([value, name]) => {
          const option = element("option", "", name);
          option.value = value;
          select.append(option);
        });
        select.value = state.preferences[index] || "";
        label.append(select);
        fields.append(label);
      }
      const submit = element("button", "daily-dj-primary", message(hasToday ? "save" : "generate"));
      submit.type = "submit";
      fieldset.append(fields, submit);
      form.append(fieldset);
      if (!hasToday) return form;
      const details = element("details", "daily-dj-settings");
      details.append(element("summary", "", message("adjust")), form);
      return details;
    }
    function card(item, index) {
      const article = element("article", `daily-dj-card daily-dj-${item.kind}`);
      article.dataset.dailyKey = item.key;
      const top = element("div", "daily-dj-card-top");
      top.append(element("span", "daily-dj-number", String(index + 1).padStart(2, "0")), element("span", "daily-dj-kind", message(item.kind)));
      const title = element("h5", "", item.artist);
      const reasonKey = `${item.reason}Reason`;
      const actions = element("div", "daily-dj-card-actions");
      const listen = button(message("listen"), "listen", "daily-dj-listen");
      listen.dataset.key = item.key;
      const source = element("a", "daily-dj-source", `${message("source")} ↗`);
      source.href = item.url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.dataset.dailyAction = "source";
      actions.append(listen, source);
      const feedback = element("div", "daily-dj-feedback");
      feedback.setAttribute("role", "group");
      feedback.setAttribute("aria-label", message("feedback", { artist: item.artist }));
      const current = state.feedback.find((entry) => entry.artistKey === item.artistKey)?.action;
      const likeReached = options.getLikeUsage?.()?.reached === true;
      for (const action of ["like", "known", "pass"]) {
        const control = button(message(action), "feedback");
        control.dataset.key = item.key;
        control.dataset.feedback = action;
        control.setAttribute("aria-pressed", String(current === action));
        if (action === "like" && current !== action && likeReached) {
          control.dataset.dailyLikeLimit = "blocked";
          control.setAttribute("aria-disabled", "true");
          control.title = message("likeLimit");
        }
        feedback.append(control);
      }
      article.append(top, title, element("p", "daily-dj-style", `${item.styleLabel || item.style} · ${item.platform}`), element("p", "daily-dj-set", item.title), element("p", "daily-dj-reason", message(reasonKey, { style: item.styleLabel || item.style })), actions, feedback);
      return article;
    }
    function renderReminder() {
      const details = element("details", "daily-dj-settings");
      details.id = "dailyDjReminderSettings";
      details.append(element("summary", "", message("reminder")));
      if (!options.reminder || !reminder || (reminder.available !== true && reminder.developmentPreview !== true)) {
        details.append(element("p", "daily-dj-muted", message("reminderUnsupported")));
        return details;
      }
      const form = element("form", "daily-dj-reminder");
      form.dataset.dailyForm = "reminder";
      const label = element("label", "", message("time"));
      const time = element("input");
      time.type = "time"; time.name = "time"; time.required = true; time.value = reminder.time || "19:00";
      label.append(time);
      const submit = element("button", "", message(busy ? "working" : "enable"));
      submit.type = "submit"; submit.disabled = busy;
      form.append(element("p", "daily-dj-muted", message("reminderHint")), label, submit);
      if (reminder.enabled) {
        const disable = button(message("disable"), "disable-reminder");
        disable.disabled = busy;
        form.append(disable, element("p", "daily-dj-muted", message("reminderOn", { time: reminder.time })));
      }
      details.append(form);
      return details;
    }
    function render() {
      syncIdentity();
      host.hidden = false;
      host.replaceChildren();
      const header = element("div", "daily-dj-heading");
      const copy = element("div");
      const title = element("h4", "", message("title"));
      title.id = "dailyDjTitle";
      copy.append(element("p", "daily-dj-kicker", message("kicker")), title, element("p", "daily-dj-tagline", message("intro")));
      const badgeKey = access === "premium" ? "premium" : access === "preview" ? "preview" : "unavailable";
      header.append(copy, element("span", "daily-dj-badge", message(badgeKey)));
      host.append(header, element("p", "daily-dj-description", message("description")));
      const canUse = access === "preview" || access === "premium";
      host.append(element("p", "daily-dj-muted", message(access === "premium" ? "memberNote" : canUse ? "accessNote" : "lockedNote")));
      if (!canUse) return;
      const toggle = button(message(opened ? "close" : "open"), "toggle", opened ? "daily-dj-collapse" : "daily-dj-primary");
      toggle.setAttribute("aria-expanded", String(opened));
      toggle.setAttribute("aria-controls", "dailyDjBody");
      host.append(toggle);
      const body = element("div", "daily-dj-body");
      body.id = "dailyDjBody"; body.hidden = !opened;
      host.append(body);
      if (!opened) return;
      const hasHistory = state.history.length > 0;
      const selection = hasHistory ? generate() : null;
      const nav = element("div", "daily-dj-navigation");
      nav.setAttribute("role", "group"); nav.setAttribute("aria-label", message("title"));
      for (const tab of ["today", "history"]) {
        const control = button(message(tab), tab);
        control.setAttribute("aria-pressed", String(view === tab));
        nav.append(control);
      }
      body.append(nav);
      if (view === "today") {
        body.append(preferencesForm(Boolean(selection?.items.length)));
        if (selection) {
          body.append(element("p", "daily-dj-date", message("summary", { count: selection.items.length, date: formatDate(selection.date) })));
          const cards = element("div", "daily-dj-grid");
          selection.items.forEach((item, index) => cards.append(card(item, index)));
          body.append(cards);
          if (selection.items.length < 3) body.append(element("p", "daily-dj-muted", message(selection.items.length ? "partial" : "empty", { count: selection.items.length })));
          if (selection.items.length) body.append(element("p", "daily-dj-muted", message("next")));
        }
      } else {
        const history = state.history.filter((entry) => entry.date !== core.dayKey());
        if (!history.length) body.append(element("p", "daily-dj-muted", message("historyEmpty")));
        for (const entry of history) {
          const details = element("details", "daily-dj-history-entry");
          details.append(element("summary", "", `${formatDate(entry.date)} · ${entry.items.map((item) => item.artist).join(", ")}`));
          details.addEventListener("toggle", () => {
            if (!details.open || details.querySelector(".daily-dj-grid")) return;
            const cards = element("div", "daily-dj-grid");
            entry.items.forEach((item, index) => cards.append(card(item, index)));
            details.append(cards);
          });
          body.append(details);
        }
      }
      body.append(renderReminder(), element("p", "daily-dj-footnote", message("local")));
      const status = element("p", "daily-dj-status");
      status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
      body.append(status);
      if (storageFailed) announce("storageError");
    }
    function findItem(key) { return state.history.flatMap((entry) => entry.items).find((item) => item.key === key); }
    async function updateReminder(time) {
      if (!options.reminder || (reminder?.available !== true && reminder?.developmentPreview !== true) || busy || (access !== "preview" && access !== "premium")) return;
      const context = identity;
      busy = true;
      render();
      host.querySelector("#dailyDjReminderSettings")?.setAttribute("open", "");
      try {
        const result = time ? await options.reminder.configure(time, options.getLanguage()) : await options.reminder.cancel();
        if (identity !== context) return;
        reminder = result;
        busy = false; render();
        host.querySelector("#dailyDjReminderSettings")?.setAttribute("open", "");
        announce(result.denied ? "reminderDenied" : time ? "reminderOn" : "reminderOff", { time: result.time });
      } catch (_) { if (identity === context) { busy = false; render(); host.querySelector("#dailyDjReminderSettings")?.setAttribute("open", ""); announce("reminderError"); } }
      finally { busy = false; }
    }
    host.addEventListener("click", (event) => {
      const target = event.target.closest("[data-daily-action]");
      if (!target || !host.contains(target) || (access !== "preview" && access !== "premium")) return;
      const action = target.dataset.dailyAction;
      if (action === "source") { options.onExternalOpen?.(); return; }
      if (action === "toggle") { opened = !opened; render(); host.querySelector('[data-daily-action="toggle"]')?.focus({ preventScroll: true }); return; }
      if (["today", "history"].includes(action)) { view = action; render(); host.querySelector(`[data-daily-action="${action}"]`)?.focus({ preventScroll: true }); return; }
      if (action === "disable-reminder") { void updateReminder(null); return; }
      const item = findItem(target.dataset.key);
      if (!item) return;
      if (action === "listen") {
        if (options.onOpen(item) === false) announce("unavailableSet");
      }
      if (action === "feedback") {
        const prior = state.feedback.find((entry) => entry.artistKey === item.artistKey)?.action;
        if (target.dataset.feedback === "like" && prior !== "like" && options.consumeLike?.() === false) {
          announce("likeLimit");
          return;
        }
        state = core.recordFeedback(state, item, target.dataset.feedback);
        save();
        // Update pressed state without replacing the focused control or collapsing history.
        const current = state.feedback.find((entry) => entry.artistKey === item.artistKey)?.action;
        options.onFeedback?.(item, current || "undo", prior || "");
        host.querySelectorAll('[data-daily-action="feedback"]').forEach((control) => {
          const candidate = findItem(control.dataset.key);
          if (candidate?.artistKey === item.artistKey) control.setAttribute("aria-pressed", String(control.dataset.feedback === current));
        });
        announce(storageFailed ? "storageError" : current ? "feedbackSaved" : "feedbackRemoved");
      }
    });
    host.addEventListener("submit", (event) => {
      const form = event.target;
      if (!form.dataset.dailyForm || (access !== "preview" && access !== "premium")) return;
      event.preventDefault();
      if (form.dataset.dailyForm === "reminder") { void updateReminder(form.elements.time.value); return; }
      const existing = state.history.some((entry) => entry.date === core.dayKey());
      state.preferences = [...new Set([form.elements.style0.value, form.elements.style1.value].filter(Boolean))];
      const selection = generate(); render();
      announce(storageFailed ? "storageError" : existing ? "saved" : selection.items.length ? "next" : "empty");
      host.querySelector(existing ? ".daily-dj-settings summary" : '[data-daily-action="listen"]')?.focus({ preventScroll: true });
    });
    let lastDate = core.dayKey();
    function refreshDay() {
      const date = core.dayKey();
      if (date === lastDate || document.hidden) return;
      lastDate = date;
      if (opened) render();
    }
    root.addEventListener("focus", refreshDay);
    document.addEventListener("visibilitychange", refreshDay);
    const timer = root.setInterval(refreshDay, 60000);
    syncIdentity();
    render();
    const resolveAccess = async () => {
      try {
        const mode = await options.getAccess();
        access = mode === "premium" || mode === "preview" ? mode : "unavailable";
      } catch (_) {
        access = "unavailable";
      }
      render();
      return access;
    };
    void resolveAccess();
    if (options.reminder) options.reminder.status().then((result) => { reminder = result; render(); }).catch(() => {});
    return {
      refresh: render,
      refreshAccess: resolveAccess,
      open() { syncIdentity(); opened = true; view = "today"; render(); },
      reset() { identity = ""; state = null; opened = false; render(); },
      destroy() { root.clearInterval(timer); root.removeEventListener("focus", refreshDay); document.removeEventListener("visibilitychange", refreshDay); }
    };
  }
  root.SonicDailyDjsUi = Object.freeze({ create });
})(window);

;
/* daily-radar */
/* Sonic Daily Radar: deterministic track curation shared by the UI and tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SonicDailyRadar = api;
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";

  const HISTORY_LIMIT = 30;
  const FEEDBACK_LIMIT = 600;
  const text = (value, limit = 240) => typeof value === "string" ? value.trim().slice(0, limit) : "";
  const normalize = (value) => text(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  function hash(value) {
    let result = 2166136261;
    for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
    return result >>> 0;
  }

  function dayKey(now = new Date()) {
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid daily radar date");
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function cleanItem(value) {
    if (!value || typeof value !== "object") return null;
    const artist = text(value.artist);
    const song = text(value.song);
    const style = text(value.style, 80);
    const key = text(value.key, 300) || normalize(`${artist}::${song}`);
    if (!key || !artist || !song || !style) return null;
    return {
      key,
      artist,
      artistKey: normalize(artist),
      song,
      style,
      styleLabel: text(value.styleLabel, 120) || style,
      family: text(value.family, 80) || "other",
      bpm: text(value.bpm, 40),
      energy: text(value.energy, 40),
      label: text(value.label, 160),
      lane: ["anchor", "bridge", "wildcard", "refresh"].includes(value.lane) ? value.lane : "anchor",
      reason: ["taste", "likes", "bridge", "wildcard", "starter", "refresh"].includes(value.reason) ? value.reason : "starter"
    };
  }

  function createState(raw, seed = "sonic") {
    const input = raw && typeof raw === "object" && raw.version === 1 ? raw : {};
    const history = [];
    const seenDates = new Set();
    for (const entry of Array.isArray(input.history) ? input.history : []) {
      const date = text(entry?.date, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seenDates.has(date)) continue;
      const artists = new Set();
      const tracks = new Set();
      const items = (Array.isArray(entry?.items) ? entry.items : []).map(cleanItem).filter((item) => {
        if (!item || artists.has(item.artistKey) || tracks.has(item.key)) return false;
        artists.add(item.artistKey);
        tracks.add(item.key);
        return true;
      }).slice(0, 3);
      if (!items.length) continue;
      history.push({ date, items });
      seenDates.add(date);
    }

    const feedback = [];
    const seenFeedback = new Set();
    for (const entry of Array.isArray(input.feedback) ? input.feedback : []) {
      const key = text(entry?.key, 300);
      const action = text(entry?.action, 20);
      if (!key || seenFeedback.has(key) || !["like", "known", "pass"].includes(action)) continue;
      seenFeedback.add(key);
      feedback.push({
        key,
        artistKey: normalize(entry?.artistKey),
        style: text(entry?.style, 80),
        family: text(entry?.family, 80),
        action
      });
    }

    return {
      version: 1,
      seed: text(input.seed, 120) || text(seed, 120) || "sonic",
      history: history.sort((a, b) => b.date.localeCompare(a.date)).slice(0, HISTORY_LIMIT),
      feedback: feedback.slice(0, FEEDBACK_LIMIT)
    };
  }

  function mergeStates(localRaw, cloudRaw, seed = "sonic") {
    const local = createState(localRaw, seed);
    const cloud = createState(cloudRaw, local.seed);
    const byDate = new Map();
    [...cloud.history, ...local.history].forEach((entry) => {
      if (!byDate.has(entry.date)) byDate.set(entry.date, entry);
    });
    const byKey = new Map();
    [...cloud.feedback, ...local.feedback].forEach((entry) => {
      if (!byKey.has(entry.key)) byKey.set(entry.key, entry);
    });
    return createState({
      version: 1,
      seed: cloud.seed || local.seed,
      history: [...byDate.values()],
      feedback: [...byKey.values()]
    }, seed);
  }

  function recordFeedback(stateRaw, itemRaw, action) {
    const state = createState(stateRaw);
    const item = cleanItem(itemRaw);
    if (!item || !["like", "known", "pass"].includes(action)) return state;
    const prior = state.feedback.find((entry) => entry.key === item.key);
    state.feedback = state.feedback.filter((entry) => entry.key !== item.key);
    if (prior?.action !== action) {
      state.feedback.unshift({ key: item.key, artistKey: item.artistKey, style: item.style, family: item.family, action });
    }
    state.feedback = state.feedback.slice(0, FEEDBACK_LIMIT);
    return state;
  }

  function countSignals(values = []) {
    const result = new Map();
    (Array.isArray(values) ? values : []).forEach((value) => {
      const key = text(value, 80);
      if (key) result.set(key, (result.get(key) || 0) + 1);
    });
    return result;
  }

  function selectDaily({ catalog = [], state: stateRaw, signals = {}, now = new Date() }) {
    const state = createState(stateRaw);
    const date = dayKey(now);
    const existing = state.history.find((entry) => entry.date === date);
    if (existing) return { state, selection: existing, cached: true };

    const liked = countSignals(signals.likedStyles);
    const preferred = countSignals(signals.preferredStyles);
    const disliked = countSignals(signals.dislikedStyles);
    const blockedKeys = new Set((signals.blockedTrackKeys || []).map((value) => text(value, 300)).filter(Boolean));
    const knownKeys = new Set((signals.knownTrackKeys || []).map((value) => text(value, 300)).filter(Boolean));
    const blockedArtists = new Set((signals.blockedArtists || []).map(normalize).filter(Boolean));
    for (const entry of state.feedback) {
      if (entry.action === "like") liked.set(entry.style, (liked.get(entry.style) || 0) + 3);
      if (entry.action === "pass") {
        blockedKeys.add(entry.key);
        disliked.set(entry.style, (disliked.get(entry.style) || 0) + 2);
      }
      if (entry.action === "known") knownKeys.add(entry.key);
    }

    const candidates = [];
    const seenKeys = new Set();
    for (const raw of Array.isArray(catalog) ? catalog : []) {
      const item = cleanItem(raw);
      if (!item || seenKeys.has(item.key) || blockedKeys.has(item.key) || knownKeys.has(item.key) || blockedArtists.has(item.artistKey)) continue;
      seenKeys.add(item.key);
      candidates.push(item);
    }

    const recentTrack = new Map();
    const recentArtist = new Map();
    state.history.filter((entry) => entry.date < date).forEach((entry, index) => {
      entry.items.forEach((item) => {
        if (!recentTrack.has(item.key)) recentTrack.set(item.key, index);
        if (!recentArtist.has(item.artistKey)) recentArtist.set(item.artistKey, index);
      });
    });

    const styleScore = (style) => (liked.get(style) || 0) * 5 + (preferred.get(style) || 0) * 8 - (disliked.get(style) || 0) * 6;
    const rankedStyles = [...new Set(candidates.map((item) => item.style))].sort((a, b) => styleScore(b) - styleScore(a) || a.localeCompare(b));
    const leadStyle = rankedStyles[0] || "";
    const leadFamily = candidates.find((item) => item.style === leadStyle)?.family || "";
    const score = (item, lane) => {
      let value = styleScore(item.style);
      if (lane === "anchor" && item.style === leadStyle) value += 60;
      if (lane === "bridge" && leadFamily && item.family === leadFamily && item.style !== leadStyle) value += 42;
      if (lane === "wildcard" && leadFamily && item.family !== leadFamily) value += 38;
      if (!recentTrack.has(item.key)) value += 18;
      if (!recentArtist.has(item.artistKey)) value += 12;
      return value + hash(`${state.seed}:${date}:${lane}:${item.key}`) / 4294967296;
    };

    const picked = [];
    const choose = (lane) => {
      let pool = candidates.filter((item) => !picked.some((pickedItem) => pickedItem.key === item.key || pickedItem.artistKey === item.artistKey));
      if (lane === "anchor" && leadStyle) {
        const matching = pool.filter((item) => item.style === leadStyle);
        if (matching.length) pool = matching;
      }
      if (lane === "bridge" && leadFamily) {
        const bridge = pool.filter((item) => item.family === leadFamily && item.style !== leadStyle);
        const family = pool.filter((item) => item.family === leadFamily);
        if (bridge.length || family.length) pool = bridge.length ? bridge : family;
      }
      if (lane === "wildcard" && leadFamily) {
        const wildcard = pool.filter((item) => item.family !== leadFamily);
        if (wildcard.length) pool = wildcard;
      }
      const fresh = pool.filter((item) => !recentTrack.has(item.key) && !recentArtist.has(item.artistKey));
      if (fresh.length) pool = fresh;
      pool.sort((a, b) => score(b, lane) - score(a, lane) || a.key.localeCompare(b.key));
      const item = pool[0];
      if (!item) return;
      const revisited = recentTrack.has(item.key) || recentArtist.has(item.artistKey);
      const reason = revisited
        ? "refresh"
        : lane === "wildcard"
          ? "wildcard"
          : lane === "bridge"
            ? "bridge"
            : (liked.get(item.style) || 0) > 0
              ? "likes"
              : (preferred.get(item.style) || 0) > 0
                ? "taste"
                : "starter";
      picked.push({ ...item, lane: revisited ? "refresh" : lane, reason });
    };

    choose("anchor");
    choose("bridge");
    choose("wildcard");
    const selection = { date, items: picked };
    if (picked.length) state.history = [selection, ...state.history].slice(0, HISTORY_LIMIT);
    return { state, selection, cached: false };
  }

  return Object.freeze({ HISTORY_LIMIT, FEEDBACK_LIMIT, normalize, hash, dayKey, cleanItem, createState, mergeStates, recordFeedback, selectDaily });
});

;
/* daily-radar-ui */
(function (root) {
  "use strict";

  const COLLAPSED_STORAGE_KEY = "sonic:dailyRadarCollapsed:v1";

  const COPY = {
    pt: {
      kicker: "SONIC PREMIUM · RADAR DIÁRIO", title: "Seu perfil vira descoberta.",
      description: "O radar aprende com suas reações e entrega afinidade, expansão e surpresa — com um motivo para cada escolha.",
      premium: "Premium ativo", preview: "Prévia local", locked: "Incluído no Premium", open: "Abrir o radar de hoje", close: "Recolher radar",
      upgrade: "Conhecer Sonic Premium", today: "Hoje", history: "Histórico", emptyHistory: "O histórico aparece conforme você abre novos radares.",
      hideCard: "Ocultar card do Sonic Premium", showCard: "Mostrar Premium",
      anchor: "ALTA AFINIDADE", bridge: "EXPANSÃO", wildcard: "FORA DA BOLHA", refresh: "REVISITA INTELIGENTE",
      tasteReason: "Segue a direção que você escolheu no seu perfil.", likesReason: "Aprendeu com as faixas que você curtiu.",
      bridgeReason: "Amplia seu gosto sem sair da mesma família sonora.", wildcardReason: "Uma aposta de outra família para evitar uma bolha musical.",
      starterReason: "Um ponto de partida confiável; suas reações refinam os próximos dias.", refreshReason: "Uma revisita espaçada porque as opções inéditas deste recorte diminuíram.",
      listen: "Ouvir agora", like: "Curti", known: "Já conheço", pass: "Não combina", feedback: "Avaliar {song}, de {artist}",
      saved: "Sinal salvo. O radar de amanhã já leva isso em conta.", removed: "Sinal removido.", next: "Um novo radar chega amanhã.",
      sync: "Sincronizado com sua conta", local: "Salvo neste aparelho", syncError: "Salvo neste aparelho; a sincronização será tentada novamente.",
      loading: "Preparando seu radar…", unavailable: "O radar não encontrou três faixas reproduzíveis agora. Tente novamente em instantes.", summary: "{count} faixas · {date}"
    },
    en: {
      kicker: "SONIC PREMIUM · DAILY RADAR", title: "Your profile becomes discovery.",
      description: "The radar learns from your reactions and delivers affinity, expansion, and surprise — with a reason for every pick.",
      premium: "Premium active", preview: "Local preview", locked: "Included with Premium", open: "Open today's radar", close: "Collapse radar",
      upgrade: "Meet Sonic Premium", today: "Today", history: "History", emptyHistory: "History appears as you open new daily radars.",
      hideCard: "Hide the Sonic Premium card", showCard: "Show Premium",
      anchor: "HIGH AFFINITY", bridge: "EXPANSION", wildcard: "OUTSIDE THE BUBBLE", refresh: "SMART REVISIT",
      tasteReason: "Follows the direction you chose in your profile.", likesReason: "Learned from tracks you liked.",
      bridgeReason: "Expands your taste while staying in the same sonic family.", wildcardReason: "A pick from another family to avoid a music bubble.",
      starterReason: "A reliable starting point; your reactions refine future days.", refreshReason: "A spaced revisit after unseen options in this lane ran low.",
      listen: "Listen now", like: "Like", known: "Already know", pass: "Not for me", feedback: "Rate {song} by {artist}",
      saved: "Signal saved. Tomorrow's radar will use it.", removed: "Signal removed.", next: "A new radar arrives tomorrow.",
      sync: "Synced with your account", local: "Saved on this device", syncError: "Saved on this device; sync will retry.",
      loading: "Preparing your radar…", unavailable: "The radar could not find three playable tracks right now. Try again shortly.", summary: "{count} tracks · {date}"
    },
    es: {
      kicker: "SONIC PREMIUM · RADAR DIARIO", title: "Tu perfil se convierte en descubrimiento.",
      description: "El radar aprende de tus reacciones y entrega afinidad, expansión y sorpresa, con una razón para cada elección.",
      premium: "Premium activo", preview: "Vista previa local", locked: "Incluido en Premium", open: "Abrir el radar de hoy", close: "Ocultar radar",
      upgrade: "Conocer Sonic Premium", today: "Hoy", history: "Historial", emptyHistory: "El historial aparece a medida que abres nuevos radares.",
      hideCard: "Ocultar tarjeta de Sonic Premium", showCard: "Mostrar Premium",
      anchor: "ALTA AFINIDAD", bridge: "EXPANSIÓN", wildcard: "FUERA DE LA BURBUJA", refresh: "REVISITA INTELIGENTE",
      tasteReason: "Sigue la dirección que elegiste en tu perfil.", likesReason: "Aprendió de las pistas que te gustaron.",
      bridgeReason: "Amplía tu gusto sin salir de la misma familia sonora.", wildcardReason: "Una apuesta de otra familia para evitar una burbuja musical.",
      starterReason: "Un punto de partida fiable; tus reacciones refinan los próximos días.", refreshReason: "Una revisita espaciada porque disminuyeron las opciones inéditas.",
      listen: "Escuchar ahora", like: "Me gusta", known: "Ya conozco", pass: "No va conmigo", feedback: "Evaluar {song}, de {artist}",
      saved: "Señal guardada. El radar de mañana la tendrá en cuenta.", removed: "Señal eliminada.", next: "Mañana llega un nuevo radar.",
      sync: "Sincronizado con tu cuenta", local: "Guardado en este dispositivo", syncError: "Guardado en este dispositivo; se reintentará la sincronización.",
      loading: "Preparando tu radar…", unavailable: "El radar no encontró tres pistas reproducibles ahora. Inténtalo de nuevo en unos instantes.", summary: "{count} pistas · {date}"
    }
  };

  function create(options) {
    const core = root.SonicDailyRadar;
    const host = options.root;
    if (!core || !host) return null;
    let identity = "";
    let storageKey = "";
    let state = null;
    let selection = null;
    let access = "unavailable";
    let opened = false;
    let view = "today";
    let cloudState = "local";
    let syncTimer = 0;
    let destroyed = false;
    let collapsed = false;
    try {
      collapsed = root.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "collapsed";
    } catch (_) { /* The card can still be hidden for the current session. */ }

    const message = (key, vars = {}) => {
      let result = (COPY[options.getLanguage()] || COPY.en)[key] || key;
      Object.entries(vars).forEach(([name, value]) => { result = result.replaceAll(`{${name}}`, String(value)); });
      return result;
    };
    const element = (tag, className = "", content) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (content !== undefined) node.textContent = content;
      return node;
    };
    const button = (label, action, className = "") => {
      const node = element("button", className, label);
      node.type = "button";
      node.dataset.radarAction = action;
      return node;
    };

    function setCollapsed(value) {
      collapsed = value;
      try {
        if (collapsed) root.localStorage.setItem(COLLAPSED_STORAGE_KEY, "collapsed");
        else root.localStorage.removeItem(COLLAPSED_STORAGE_KEY);
      } catch (_) { /* Keep the in-memory preference when storage is unavailable. */ }
    }

    function syncIdentity() {
      const nextIdentity = options.getIdentity();
      if (nextIdentity === identity && state) return false;
      identity = nextIdentity;
      storageKey = options.getStorageKey();
      let stored = null;
      try {
        const raw = storageKey ? root.localStorage.getItem(storageKey) : "";
        if (raw && raw.length < 1000000) stored = JSON.parse(raw);
      } catch (_) { /* The in-memory state remains available. */ }
      state = core.createState(stored, root.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
      selection = null;
      opened = access === "premium";
      view = "today";
      cloudState = "local";
      return true;
    }

    function persistLocal() {
      try {
        if (storageKey) root.localStorage.setItem(storageKey, JSON.stringify(state));
      } catch (_) { /* Cloud sync can still preserve Premium state. */ }
    }

    function scheduleCloudSave() {
      if (access !== "premium" || !options.saveCloud) return;
      root.clearTimeout(syncTimer);
      cloudState = "saving";
      syncTimer = root.setTimeout(async () => {
        try {
          await options.saveCloud(state);
          if (!destroyed) { cloudState = "synced"; renderStatus(); }
        } catch (_) {
          if (!destroyed) { cloudState = "error"; renderStatus(); }
        }
      }, 260);
    }

    function save() {
      persistLocal();
      scheduleCloudSave();
    }

    function ensureSelection() {
      if (selection?.date === core.dayKey()) return selection;
      const result = core.selectDaily({ catalog: options.getCatalog(), state, signals: options.getSignals() });
      state = result.state;
      selection = result.selection;
      if (!result.cached) save();
      return selection;
    }

    function formatDate(date) {
      const [year, month, day] = String(date).split("-").map(Number);
      const locale = { pt: "pt-BR", es: "es", en: "en" }[options.getLanguage()] || "en";
      return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(new Date(year, month - 1, day, 12));
    }

    function reasonFor(item) {
      return message(`${item.reason}Reason`);
    }

    function renderCard(item, index) {
      const article = element("article", `daily-radar-card is-${item.lane}`);
      article.dataset.radarKey = item.key;
      const header = element("div", "daily-radar-card-head");
      header.append(element("span", "daily-radar-index", String(index + 1).padStart(2, "0")), element("span", "daily-radar-lane", message(item.lane)));
      const song = element("h4", "daily-radar-song", item.song);
      const artist = element("p", "daily-radar-artist", item.artist);
      const meta = element("p", "daily-radar-meta", [item.styleLabel, item.bpm, item.energy].filter(Boolean).join(" · "));
      const reason = element("p", "daily-radar-reason", reasonFor(item));
      const actions = element("div", "daily-radar-actions");
      const listen = button(message("listen"), "listen", "daily-radar-listen");
      listen.dataset.key = item.key;
      actions.append(listen);
      const feedback = element("div", "daily-radar-feedback");
      feedback.setAttribute("role", "group");
      feedback.setAttribute("aria-label", message("feedback", item));
      const current = state.feedback.find((entry) => entry.key === item.key)?.action || "";
      ["like", "known", "pass"].forEach((action) => {
        const control = button(message(action), "feedback");
        control.dataset.key = item.key;
        control.dataset.feedback = action;
        control.setAttribute("aria-pressed", String(current === action));
        feedback.append(control);
      });
      article.append(header, song, artist, meta, reason, actions, feedback);
      return article;
    }

    function renderStatus(textKey = "") {
      const node = host.querySelector(".daily-radar-status");
      if (!node) return;
      node.textContent = textKey ? message(textKey) : cloudState === "synced" ? message("sync") : cloudState === "error" ? message("syncError") : message("local");
    }

    function render() {
      syncIdentity();
      host.hidden = false;
      host.classList.toggle("is-collapsed", collapsed);
      host.replaceChildren();
      const visibility = button("", "visibility", "daily-radar-visibility");
      const visibilityLabel = message(collapsed ? "showCard" : "hideCard");
      visibility.setAttribute("aria-label", visibilityLabel);
      visibility.setAttribute("title", visibilityLabel);
      visibility.setAttribute("aria-expanded", String(!collapsed));
      visibility.setAttribute("aria-controls", "dailyRadarContent");
      const icon = element("span", "daily-radar-visibility-icon");
      icon.setAttribute("aria-hidden", "true");
      if (collapsed) visibility.append(element("span", "", visibilityLabel));
      visibility.append(icon);
      const content = element("div", "daily-radar-content");
      content.id = "dailyRadarContent";
      content.hidden = collapsed;
      host.append(visibility, content);
      if (collapsed) return;

      const heading = element("div", "daily-radar-heading");
      const headingCopy = element("div", "daily-radar-heading-copy");
      headingCopy.append(element("p", "daily-radar-kicker", message("kicker")), element("h3", "daily-radar-title", message("title")));
      const badgeKey = access === "premium" ? "premium" : access === "preview" ? "preview" : "locked";
      heading.append(headingCopy, element("span", "daily-radar-badge", message(badgeKey)));
      content.append(heading, element("p", "daily-radar-description", message("description")));

      const canUse = access === "premium" || access === "preview";
      if (!canUse) {
        content.append(button(message("upgrade"), "upgrade", "daily-radar-upgrade"));
        return;
      }

      const toggle = button(message(opened ? "close" : "open"), "toggle", "daily-radar-toggle");
      toggle.setAttribute("aria-expanded", String(opened));
      toggle.setAttribute("aria-controls", "dailyRadarBody");
      content.append(toggle);
      if (!opened) return;

      const body = element("div", "daily-radar-body");
      body.id = "dailyRadarBody";
      const navigation = element("div", "daily-radar-navigation");
      navigation.setAttribute("role", "group");
      ["today", "history"].forEach((tab) => {
        const control = button(message(tab), tab);
        control.setAttribute("aria-pressed", String(view === tab));
        navigation.append(control);
      });
      body.append(navigation);

      if (view === "today") {
        const today = ensureSelection();
        if (!today?.items?.length) body.append(element("p", "daily-radar-empty", message("unavailable")));
        else {
          body.append(element("p", "daily-radar-summary", message("summary", { count: today.items.length, date: formatDate(today.date) })));
          const grid = element("div", "daily-radar-grid");
          today.items.forEach((item, index) => grid.append(renderCard(item, index)));
          body.append(grid, element("p", "daily-radar-next", message("next")));
        }
      } else {
        const history = state.history.filter((entry) => entry.date !== core.dayKey());
        if (!history.length) body.append(element("p", "daily-radar-empty", message("emptyHistory")));
        history.forEach((entry) => {
          const details = element("details", "daily-radar-history");
          details.append(element("summary", "", `${formatDate(entry.date)} · ${entry.items.map((item) => item.song).join(", ")}`));
          details.addEventListener("toggle", () => {
            if (!details.open || details.querySelector(".daily-radar-grid")) return;
            const grid = element("div", "daily-radar-grid");
            entry.items.forEach((item, index) => grid.append(renderCard(item, index)));
            details.append(grid);
          });
          body.append(details);
        });
      }
      const status = element("p", "daily-radar-status");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      body.append(status);
      content.append(body);
      renderStatus();
    }

    function findItem(key) {
      return state.history.flatMap((entry) => entry.items).find((item) => item.key === key) || null;
    }

    host.addEventListener("click", (event) => {
      const target = event.target.closest("[data-radar-action]");
      if (!target || !host.contains(target)) return;
      const action = target.dataset.radarAction;
      if (action === "visibility") {
        setCollapsed(!collapsed);
        render();
        host.querySelector(".daily-radar-visibility")?.focus({ preventScroll: true });
        return;
      }
      if (action === "upgrade") { options.onUpgrade?.(); return; }
      if (access !== "premium" && access !== "preview") return;
      if (action === "toggle") { opened = !opened; render(); return; }
      if (action === "today" || action === "history") { view = action; render(); return; }
      const item = findItem(target.dataset.key);
      if (!item) return;
      if (action === "listen") { options.onOpen?.(item); return; }
      if (action === "feedback") {
        const prior = state.feedback.find((entry) => entry.key === item.key)?.action || "";
        const selected = target.dataset.feedback;
        state = core.recordFeedback(state, item, selected);
        save();
        const current = state.feedback.find((entry) => entry.key === item.key)?.action || "";
        if (current) options.onFeedback?.(item, current, prior);
        render();
        renderStatus(current ? "saved" : "removed");
      }
    });

    async function resolveAccess() {
      try {
        access = await options.getAccess();
        if (!["premium", "preview"].includes(access)) access = "unavailable";
        syncIdentity();
        if (access === "premium" && options.loadCloud) {
          cloudState = "saving";
          const cloud = await options.loadCloud();
          if (cloud) {
            state = core.mergeStates(state, cloud, state.seed);
            persistLocal();
          }
          cloudState = "synced";
        }
      } catch (_) {
        if (access !== "preview") access = "unavailable";
        cloudState = "error";
      }
      render();
      return access;
    }

    syncIdentity();
    render();
    void resolveAccess();
    return {
      refresh: render,
      refreshAccess: resolveAccess,
      open() { setCollapsed(false); opened = true; view = "today"; render(); },
      reset() { identity = ""; state = null; selection = null; render(); },
      destroy() { destroyed = true; root.clearTimeout(syncTimer); }
    };
  }

  root.SonicDailyRadarUi = Object.freeze({ create });
})(window);

;
/* friend-messages */
(function installFriendMessages(scope) {
  'use strict';
  const words = {
    pt: { title:'Conversas', hint:'Só você e o amigo escolhido podem ler esta conversa.', choose:'Escolha um amigo', empty:'Uma conversa pode começar com uma descoberta.', noFriends:'Adicione ou aceite um amigo para conversar.', people:'Encontrar pessoas', send:'Enviar mensagem', text:'Sua mensagem', placeholder:'Escreva para este amigo…', track:'Faixa escolhida', removeTrack:'Retirar faixa', older:'Mensagens anteriores', refresh:'Atualizar conversa', loading:'Carregando conversa…', sent:'Mensagem enviada.', sending:'Enviando…', failed:'Não foi possível concluir. Seu rascunho foi preservado; tente novamente.', lost:'Esta conversa não está disponível. Confira sua lista de amigos.', retry:'Tentar novamente', deleted:'Mensagem removida', delete:'Remover minha mensagem', report:'Denunciar mensagem', reported:'Denúncia enviada.', block:'Bloquear pessoa', play:'Ouvir esta faixa', source:'Fonte da faixa', unavailable:'Não foi possível abrir esta gravação. Use a fonte original ou tente novamente.', opening:'Abrindo a faixa…', private:'Conversa individual', you:'Você', with:'Conversa com', attach:'Enviar esta faixa para', invalid:'Escreva uma mensagem de até 2.000 caracteres ou escolha uma faixa.', confirmDelete:'Remover esta mensagem para vocês dois?', noMessages:'Ainda não há mensagens. Diga oi ou envie uma faixa.', limit:'Limite de ações atingido. Tente mais tarde.', setup:'Mensagens ainda não estão disponíveis neste ambiente.' },
    en: { title:'Conversations', hint:'Only you and the chosen friend can read this conversation.', choose:'Choose a friend', empty:'A conversation can start with a discovery.', noFriends:'Add or accept a friend to start talking.', people:'Find people', send:'Send message', text:'Your message', placeholder:'Write to this friend…', track:'Selected track', removeTrack:'Remove track', older:'Earlier messages', refresh:'Refresh conversation', loading:'Loading conversation…', sent:'Message sent.', sending:'Sending…', failed:'Could not finish. Your draft was kept; try again.', lost:'This conversation is unavailable. Check your friends list.', retry:'Try again', deleted:'Message removed', delete:'Remove my message', report:'Report message', reported:'Report sent.', block:'Block person', play:'Listen to this track', source:'Track source', unavailable:'Could not open this recording. Use its original source or try again.', opening:'Opening track…', private:'Individual conversation', you:'You', with:'Conversation with', attach:'Send this track to', invalid:'Write a message up to 2,000 characters or select a track.', confirmDelete:'Remove this message for both of you?', noMessages:'No messages yet. Say hello or send a track.', limit:'Action limit reached. Try again later.', setup:'Messages are not available in this environment yet.' },
    es: { title:'Conversaciones', hint:'Solo tú y el amigo elegido pueden leer esta conversación.', choose:'Elige un amigo', empty:'Una conversación puede empezar con un descubrimiento.', noFriends:'Añade o acepta a un amigo para conversar.', people:'Encontrar personas', send:'Enviar mensaje', text:'Tu mensaje', placeholder:'Escribe a este amigo…', track:'Pista elegida', removeTrack:'Quitar pista', older:'Mensajes anteriores', refresh:'Actualizar conversación', loading:'Cargando conversación…', sent:'Mensaje enviado.', sending:'Enviando…', failed:'No se pudo completar. Conservamos tu borrador; inténtalo de nuevo.', lost:'Esta conversación no está disponible. Revisa tus amigos.', retry:'Reintentar', deleted:'Mensaje eliminado', delete:'Eliminar mi mensaje', report:'Denunciar mensaje', reported:'Denuncia enviada.', block:'Bloquear persona', play:'Escuchar esta pista', source:'Fuente de la pista', unavailable:'No se pudo abrir esta grabación. Usa la fuente original o reintenta.', opening:'Abriendo pista…', private:'Conversación individual', you:'Tú', with:'Conversación con', attach:'Enviar esta pista a', invalid:'Escribe hasta 2.000 caracteres o elige una pista.', confirmDelete:'¿Eliminar este mensaje para ambos?', noMessages:'Aún no hay mensajes. Saluda o envía una pista.', limit:'Límite de acciones alcanzado. Inténtalo más tarde.', setup:'Los mensajes aún no están disponibles en este entorno.' }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function mount(root, adapter) {
    let account = '', generation = 0, requestSequence = 0, people = [], peer = null, messages = [], cursor = null, historyBoundary = null, drafts = new Map(), pendingTrack = null;
    let loading = false, sending = false, error = '', status = '', destroyed = false, opening = '';
    const t = () => words[adapter.getLanguage?.()] || words.pt;
    const key = () => adapter.getSessionKey?.() || '';
    const valid = (a,g,r) => !destroyed && a === account && a === key() && g === generation && r === peer?.relationshipId;
    const draft = () => { const id=peer?.relationshipId; if (!drafts.has(id)) drafts.set(id,{text:'',track:null,requestId:''}); return drafts.get(id); };
    const textError = err => ['conversation_not_found','message_not_found','login_required','session_changed'].includes(err?.code) ? t().lost : err?.code === 'friends_setup_required' ? t().setup : /limit/.test(err?.code || '') ? t().limit : err?.code === 'invalid_message' ? t().invalid : t().failed;
    function clearHistory() { messages=[]; cursor=null; historyBoundary=null; }
    function reset() { account=key(); generation++; requestSequence++; people=[]; peer=null; clearHistory(); drafts.clear(); pendingTrack=null; loading=false; sending=false; opening=''; error=''; status=''; render(); }
    async function api(action,data={},method='GET') { const res=await adapter.request({action,method,...data}); if (!res?.ok) throw Object.assign(new Error('messages_failed'),{code:res?.error}); return res; }
    async function load(mode='latest') {
      if (account!==key()) { reset(); return; }
      const older = mode==='older';
      if (!peer || !account || (older && !cursor)) return;
      const a=account,g=generation,r=peer.relationshipId, seq=++requestSequence;
      const current = () => valid(a,g,r) && seq===requestSequence;
      const retainHistory = mode==='latest' && historyBoundary!==null;
      const refreshBoundary = mode==='history' ? historyBoundary : retainHistory ? messages.at(-1)?.sequence : null;
      let before = older ? cursor : null;
      loading=true; error=''; render();
      try {
        const rows = [];
        let nextCursor, person;
        // Explicit refresh revalidates the opened range. Polling and sending
        // fetch only the latest page unless enough new messages leave a gap.
        do {
          const res = await api('conversation',{relationshipId:r,...(before?{before}:{})});
          if (!current()) return;
          rows.push(...res.messages);
          nextCursor = res.nextCursor || null;
          person = res.person;
          if (!refreshBoundary || !nextCursor || BigInt(nextCursor) <= BigInt(refreshBoundary)) break;
          before = nextCursor;
        } while (true);

        const visible = historyBoundary && !older ? rows.filter(row => BigInt(row.sequence) >= BigInt(historyBoundary)) : rows;
        if (visible.length < rows.length) nextCursor = visible.at(-1)?.sequence || null;
        if (older) {
          if (rows.length) historyBoundary = rows.at(-1).sequence;
          messages = [...visible.reverse(), ...messages];
        } else if (retainHistory && visible.length) {
          const oldestFresh = BigInt(visible.at(-1).sequence);
          messages = [...messages.filter(row => BigInt(row.sequence) < oldestFresh), ...visible.reverse()];
        } else {
          messages = visible.reverse();
        }
        if (!retainHistory) cursor = nextCursor;
        peer = {...peer,...person,relationshipId:r};
      } catch(err) {
        if (!current()) return;
        error=textError(err);
        if (['conversation_not_found','message_not_found','login_required','session_changed'].includes(err.code)) { drafts.delete(r); peer=null; clearHistory(); void adapter.onAccessRevoked?.(); }
      } finally { if (a===account && g===generation && seq===requestSequence) { loading=false; render(older); } }
    }
    function choose(id) {
      if (sending || account!==key()) return;
      const next=people.find(p=>p.relationshipId===id); if (!next) return;
      peer=next; generation++; requestSequence++; clearHistory(); error=''; status=''; opening='';
      if (pendingTrack) { draft().track=pendingTrack; draft().requestId=''; pendingTrack=null; }
      render(); void load();
    }
    async function send() {
      if (sending || loading || !peer || !account || account!==key()) return;
      const d=draft(), text=d.text.trim();
      if ((!text && !d.track) || text.length>2000) { error=t().invalid; render(); return; }
      d.requestId ||= scope.crypto.randomUUID();
      const a=account,g=generation,r=peer.relationshipId;
      sending=true; error=''; status=''; render();
      try {
        await api('send-message',{relationshipId:r,clientRequestId:d.requestId,text,...(d.track?{track:d.track}:{})},'POST');
        if (!valid(a,g,r)) return;
        drafts.set(r,{text:'',track:null,requestId:''}); status=t().sent;
        await load();
      } catch(err) { if(valid(a,g,r)) { error=textError(err); if(err.code==='conversation_not_found') { drafts.delete(r); peer=null; clearHistory(); void adapter.onAccessRevoked?.(); } } }
      finally { if(a===account && g===generation) { sending=false; render(); } }
    }
    function trackCard(track, id='') {
      let url=''; try { const u=new URL(track.url); if(u.protocol==='https:' && !u.username && !u.password) url=u.href; } catch(_) {}
      return `<div class="friend-message-track"><span>${esc(t().track)}</span><strong>${esc(track.title || track.song)}</strong><p>${esc(track.artist)}</p>${id?`<button type="button" data-message-action="play" data-message-id="${esc(id)}" class="friends-button primary" ${opening?'disabled':''}>${esc(opening===id?t().opening:t().play)}</button>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="friends-source">${esc(t().source)}</a>`:''}`:''}</div>`;
    }
    function render(keepPosition=false) {
      if(destroyed) return;
      const active=root.contains(document.activeElement)?document.activeElement:null;
      const selection=active?.id==='friendMessageText'?[active.selectionStart,active.selectionEnd]:null;
      const scroll=root.querySelector('.friend-message-log'); const scrollTop=scroll?.scrollTop || 0;
      const bottom=!scroll || scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<50;
      const scrollTopEdge = scroll?.getBoundingClientRect().top || 0;
      const anchor = (keepPosition || !bottom) && scroll && Array.from(scroll.children)
        .find(row => row.dataset.messageId && row.getBoundingClientRect().bottom > scrollTopEdge);
      const anchorOffset = anchor ? anchor.getBoundingClientRect().top - scrollTopEdge : 0;
      const d=peer?draft():null;
      root.className='friend-messages';
      root.innerHTML=`<div class="friend-messages-layout"><aside class="friend-message-people"><p class="friends-eyebrow">${esc(t().private)}</p><h4>${esc(pendingTrack?t().attach:t().choose)}</h4>${pendingTrack?trackCard(pendingTrack):''}${people.length?`<ul>${people.map(p=>`<li><button class="friend-message-person" type="button" data-message-action="choose" data-relationship-id="${esc(p.relationshipId)}" aria-pressed="${peer?.relationshipId===p.relationshipId}" ${sending?'disabled':''}><span class="friends-avatar" aria-hidden="true">${esc(Array.from(p.displayName || 'S')[0])}</span><span><strong>${esc(p.displayName)}</strong>${p.username?`<small>@${esc(p.username)}</small>`:''}</span></button></li>`).join('')}</ul>`:`<p>${esc(t().noFriends)}</p><button type="button" class="friends-button" data-message-action="people">${esc(t().people)}</button>`}</aside><section class="friend-message-thread" aria-label="${esc(t().title)}"><div class="friend-message-feedback" role="status" aria-live="polite">${esc(error || status)}</div>${peer?`<header class="friend-message-header"><div><p class="friends-eyebrow">${esc(t().with)}</p><h4>${esc(peer.displayName)}</h4><p>${esc(t().hint)}</p></div><div><button type="button" class="friends-button quiet" data-message-action="refresh" ${loading?'disabled':''}>${esc(t().refresh)}</button><button type="button" class="friends-button quiet" data-message-action="block">${esc(t().block)}</button></div></header>${cursor?`<button type="button" class="friends-button" data-message-action="older" ${loading?'disabled':''}>${esc(t().older)}</button>`:''}<ol class="friend-message-log" aria-label="${esc(t().title)}">${messages.map(m=>`<li class="friend-message ${m.mine?'is-mine':''}" data-message-id="${esc(m.id)}"><span class="friend-message-who">${esc(m.mine?t().you:peer.displayName)}</span>${m.deleted?`<p class="friends-muted">${esc(t().deleted)}</p>`:`${m.text?`<p class="friend-message-body">${esc(m.text)}</p>`:''}${m.track?trackCard(m.track,m.id):''}`}<time datetime="${esc(m.createdAt)}">${esc(new Date(m.createdAt).toLocaleTimeString(adapter.getLanguage?.() || 'pt',{hour:'2-digit',minute:'2-digit'}))}</time>${!m.deleted?`<button type="button" class="friends-button quiet" data-message-action="${m.mine?'delete':'report'}" data-message-id="${esc(m.id)}">${esc(m.mine?t().delete:t().report)}</button>`:''}</li>`).join('')}${!messages.length?`<li class="friend-message-empty">${esc(loading?t().loading:t().noMessages)}</li>`:''}</ol><form data-message-form><p class="friends-help">${esc(t().with)} <strong>${esc(peer.displayName)}</strong></p>${d.track?`${trackCard(d.track)}<button type="button" class="friends-button quiet" data-message-action="remove-track" ${sending?'disabled':''}>${esc(t().removeTrack)}</button>`:''}<label for="friendMessageText">${esc(t().text)}</label><textarea id="friendMessageText" rows="3" maxlength="2000" placeholder="${esc(t().placeholder)}" ${sending?'disabled':''}>${esc(d.text)}</textarea><div class="friend-message-send"><span class="friends-help" id="friendMessageCount">${d.text.length}/2000</span><button type="submit" class="friends-button primary" ${sending || loading?'disabled':''}>${esc(sending?t().sending:t().send)}</button></div></form>`:`<div class="friend-message-empty"><h4>${esc(t().empty)}</h4><p>${esc(t().hint)}</p></div>`}</section></div>`;
      const nextScroll=root.querySelector('.friend-message-log');
      if (nextScroll) {
        const nextAnchor = anchor && Array.from(nextScroll.children).find(row => row.dataset.messageId === anchor.dataset.messageId);
        nextScroll.scrollTop = nextAnchor
          ? nextScroll.scrollTop + nextAnchor.getBoundingClientRect().top - nextScroll.getBoundingClientRect().top - anchorOffset
          : bottom ? nextScroll.scrollHeight : scrollTop;
      }
      if(selection) { const input=root.querySelector('#friendMessageText'); if(input && !input.disabled) { input.focus({preventScroll:true});input.setSelectionRange(...selection); } }
    }
    async function onClick(event) {
      const button=event.target.closest('[data-message-action]'); if(!button || !root.contains(button) || button.disabled) return;
      if(account!==key()) { reset(); return; }
      const action=button.dataset.messageAction;
      if(action==='choose') return choose(button.dataset.relationshipId);
      if(action==='people') return adapter.onPeople?.();
      if(action==='refresh' || action==='older') return load(action==='older' ? 'older' : 'history');
      if(!peer) return;
      if(action==='remove-track') { draft().track=null;draft().requestId='';render();return; }
      const a=account,g=generation,r=peer.relationshipId;
      try {
        if(action==='block') { if(await adapter.onBlock?.(peer)) { if(valid(a,g,r)) { drafts.delete(r);peer=null;clearHistory();render();void adapter.onAccessRevoked?.(); } } return; }
        const message=messages.find(m=>m.id===button.dataset.messageId); if(!message) return;
        if(action==='play') {
          if(opening) return; opening=message.id; error='';render();
          const result=await adapter.openTrack(message.track,{...message,privateMessage:true});
          if(valid(a,g,r) && !result?.ok) error=t().unavailable;
        }
        if(action==='delete' && message.mine && scope.confirm(t().confirmDelete)) {
          const {message: removed} = await api('delete-message',{relationshipId:r,messageId:message.id},'POST');
          if(valid(a,g,r)) {
            // A refresh already in flight may have read the pre-deletion row.
            if (loading) { requestSequence++; loading=false; }
            messages = messages.map(row => row.id===removed.id ? removed : row);
          }
        }
        if(action==='report' && !message.mine) { await api('report-message',{relationshipId:r,messageId:message.id},'POST'); if(valid(a,g,r)) status=t().reported; }
      } catch(err) { if(valid(a,g,r)) {error=textError(err);if(err.code==='conversation_not_found'){peer=null;clearHistory();drafts.delete(r);void adapter.onAccessRevoked?.();}} }
      finally {if(a===account && g===generation){opening='';render();}}
    }
    root.addEventListener('click',onClick);
    root.addEventListener('submit',event=>{if(event.target.matches('[data-message-form]')){event.preventDefault();void send();}});
    root.addEventListener('input',event=>{if(event.target.id==='friendMessageText' && peer && account===key()){draft().text=event.target.value;draft().requestId='';root.querySelector('#friendMessageCount').textContent=`${event.target.value.length}/2000`;}});
    const timer=scope.setInterval(()=>{if(!loading && !sending && peer && !root.hidden && root.isConnected && root.getClientRects().length && document.visibilityState==='visible')void load();},30000);
    reset();
    return {
      setFriends(next) { if(account!==key()) reset();people=next || [];if(peer && !people.some(p=>p.relationshipId===peer.relationshipId)){drafts.delete(peer.relationshipId);peer=null;clearHistory();generation++;loading=false;sending=false;}render(); },
      choose,
      compose(track) { if(account!==key()) reset();pendingTrack=track;peer=null;clearHistory();generation++;requestSequence++;sending=false;loading=false;opening='';error='';status='';render(); },
      refresh:()=>load('history'), reset,
      render,
      destroy(){destroyed=true;generation++;scope.clearInterval(timer);root.replaceChildren();}
    };
  }
  scope.SonicFriendMessages={mount};
})(typeof window!=='undefined'?window:globalThis);

;
/* friends */
(function installSonicFriends(scope) {
  "use strict";
  const copy = {
    pt: {
      title: "Amigos", kicker: "O SOM TAMBÉM APROXIMA", intro: "Gente do seu radar. Descobertas para ouvir juntos.",
      audience: "Amigos aceitos", privacy: "Seu perfil público e sua biblioteca continuam com as escolhas de privacidade atuais.",
      messages: "Conversas", talk: "Conversar", feed: "Descobertas compartilhadas", people: "Pessoas", refresh: "Atualizar", loading: "Buscando seu círculo…", retry: "Tentar novamente",
      login: "Entre para encontrar seus amigos", loginHint: "Use sua conta online para enviar pedidos e compartilhar faixas. Nada será publicado ao entrar.", signIn: "Entrar na minha conta",
      identityTitle: "Como seus amigos vão conhecer você?", identityHint: "Seu nome escolhido e o @ do perfil, se houver, aparecem nos pedidos e descobertas. Foto, email, biblioteca e histórico não são compartilhados aqui.",
      name: "Nome para amigos", handle: "Usuário do seu perfil", handleHint: "O usuário é o do perfil atual; altere-o no editor de Perfil.", identitySave: "Usar este nome com amigos", identityEdit: "Alterar meu nome para amigos", identitySaved: "Nome para amigos salvo.",
      actor: "Você aparece como", identityNeeded: "Escolha seu nome para amigos antes de enviar pedidos ou compartilhar.",
      incoming: "Pedidos recebidos", outgoing: "Pedidos enviados", friends: "Seus amigos", noneIncoming: "Nenhum pedido recebido por enquanto.", noneOutgoing: "Nenhum pedido aguardando resposta.", noneFriends: "Seu círculo começa com uma pessoa. Encontre alguém ou crie um convite privado.",
      accept: "Aceitar", decline: "Recusar", cancelRequest: "Cancelar pedido", remove: "Remover amigo", accepted: "Amigos", pending: "Pedido enviado", request: "Adicionar amigo",
      find: "Encontrar pessoas", searchLabel: "Nome ou usuário público", searchHint: "A busca mostra apenas quem permitiu ser encontrado por perfil público. Perfis privados entram por convite.", search: "Buscar", noResults: "Ninguém disponível corresponde a essa busca.", searchMin: "Digite pelo menos 2 caracteres.", results: "Resultados para", searching: "Buscando pessoas…",
      inviteTitle: "Convite privado", inviteHint: "Convide alguém sem tornar seu perfil pesquisável. Abrir o link não cria uma amizade; a pessoa ainda precisa enviar um pedido e você decide.", createInvite: "Criar link de convite", inviteReady: "Seu link privado está pronto.", inviteLink: "Link de convite privado", copy: "Copiar link", copied: "Link copiado.", manualCopy: "Não foi possível copiar automaticamente. Selecione o link acima e copie.", expires: "Válido até", revoke: "Revogar convite", activeInvite: "Convite ativo", noInvites: "Nenhum convite ativo.", inviteOpened: "Você recebeu um convite de", invitePreview: "Conferindo o convite…", inviteUnavailable: "Este convite não está disponível. Ele pode ter expirado ou sido revogado.", previewAgain: "Conferir convite novamente", inviteLogin: "Entre para conferir este convite privado. Abrir o convite não aceita uma amizade.",
      requestTitle: "Enviar um pedido de amizade?", requestAudience: "Essa pessoa verá seu nome para amigos. Só depois do aceite vocês poderão ver as descobertas compartilhadas um do outro.", sendRequest: "Enviar solicitação", requestSent: "Solicitação enviada. Aguarde o aceite.", acceptedMessage: "Amizade aceita.", declinedMessage: "Pedido recusado.", canceledMessage: "Pedido cancelado.",
      removeTitle: "Remover esta amizade?", removeHint: "Vocês deixarão de ver as descobertas compartilhadas um do outro. A conversa e suas mensagens serão removidas.", removedMessage: "Amizade removida.", cancel: "Cancelar", confirmRemove: "Remover amizade",
      shareTitle: "Uma faixa para o seu círculo", chooseTrack: "Escolher uma faixa", replaceTrack: "Escolher outra faixa", chooseHint: "Escolha uma gravação no Descobrir. Seu histórico nunca é compartilhado automaticamente.", note: "O que te chamou a atenção? (opcional)", notePlaceholder: "Conte por que vale ouvir…", share: "Compartilhar com amigos", shareHint: "Este texto fica nas Descobertas compartilhadas, separado dos comentários públicos do player.", shareEmpty: "Adicione ou aceite um amigo antes de compartilhar. Sua faixa escolhida fica aqui enquanto esta conta estiver aberta.", shared: "Descoberta compartilhada com seus amigos.",
      noPosts: "A próxima descoberta pode vir de um amigo.", noPostsHint: "Quando alguém do seu círculo compartilhar uma faixa, ela aparece aqui. Você também pode abrir a conversa com uma descoberta sua.", play: "Ouvir esta faixa", opening: "Abrindo a faixa…", opened: "Faixa aberta no player.", source: "Fonte da faixa", noSource: "Sem link de origem", sharedBy: "Compartilhada por", delete: "Excluir descoberta", deleteTitle: "Excluir esta descoberta?", deleteHint: "Ela deixa de aparecer para você e seus amigos.", deleted: "Descoberta excluída.", report: "Denunciar", block: "Bloquear pessoa", working: "Aguarde…", error: "Não foi possível concluir agora. Tente novamente; suas alterações continuam aqui.", loginError: "Sua sessão precisa ser renovada. Entre novamente.", setupError: "Amigos ainda não está disponível nesta versão. Tente novamente mais tarde.", conflictError: "Este pedido mudou. Atualize para conferir a situação atual.", limitError: "Você fez muitas ações hoje. Tente novamente mais tarde.", invalidName: "Informe um nome com até 80 caracteres, sem email.", invalidTrack: "Escolha uma faixa com artista e título antes de compartilhar.", trackUnavailable: "Não foi possível abrir esta gravação agora. O link de origem continua disponível.", notFound: "Esta pessoa ou descoberta não está disponível. Atualize a página de Amigos."
    },
    en: {
      title: "Friends", kicker: "MUSIC BRINGS PEOPLE CLOSER", intro: "People in your orbit. Discoveries to hear together.", audience: "Accepted friends", privacy: "Your public profile and library keep their current privacy choices.", messages: "Conversations", talk: "Message", feed: "Shared discoveries", people: "People", refresh: "Refresh", loading: "Loading your circle…", retry: "Try again", login: "Sign in to find your friends", loginHint: "Use your online account to send requests and share tracks. Signing in publishes nothing.", signIn: "Sign in to my account",
      identityTitle: "How will your friends know you?", identityHint: "Your chosen name and profile @username, if present, appear on requests and shared discoveries. Your photo, email, library and history are not shared here.", name: "Name for friends", handle: "Your profile username", handleHint: "This is your current profile username; change it in the Profile editor.", identitySave: "Use this name with friends", identityEdit: "Change my name for friends", identitySaved: "Name for friends saved.", actor: "You appear as", identityNeeded: "Choose your name for friends before sending requests or sharing.",
      incoming: "Incoming requests", outgoing: "Sent requests", friends: "Your friends", noneIncoming: "No incoming requests yet.", noneOutgoing: "No requests awaiting a reply.", noneFriends: "Your circle starts with one person. Find someone or create a private invite.", accept: "Accept", decline: "Decline", cancelRequest: "Cancel request", remove: "Remove friend", accepted: "Friends", pending: "Request sent", request: "Add friend",
      find: "Find people", searchLabel: "Public name or username", searchHint: "Search only shows people who allowed discovery through their public profile. Private profiles use an invite.", search: "Search", noResults: "No available people match this search.", searchMin: "Enter at least 2 characters.", results: "Results for", searching: "Finding people…",
      inviteTitle: "Private invite", inviteHint: "Invite someone without making your profile searchable. Opening the link does not create a friendship; they still send a request and you decide.", createInvite: "Create invite link", inviteReady: "Your private link is ready.", inviteLink: "Private invite link", copy: "Copy link", copied: "Link copied.", manualCopy: "Automatic copy failed. Select the link above and copy it.", expires: "Valid until", revoke: "Revoke invite", activeInvite: "Active invite", noInvites: "No active invites.", inviteOpened: "You received an invite from", invitePreview: "Checking the invite…", inviteUnavailable: "This invite is unavailable. It may have expired or been revoked.", previewAgain: "Check invite again", inviteLogin: "Sign in to review this private invite. Opening it does not accept a friendship.",
      requestTitle: "Send a friend request?", requestAudience: "This person will see your name for friends. You can see each other's shared discoveries only after acceptance.", sendRequest: "Send request", requestSent: "Request sent. Wait for acceptance.", acceptedMessage: "Friend request accepted.", declinedMessage: "Request declined.", canceledMessage: "Request canceled.", removeTitle: "Remove this friendship?", removeHint: "You will no longer see each other's shared discoveries. Your conversation and its messages will be removed.", removedMessage: "Friend removed.", cancel: "Cancel", confirmRemove: "Remove friendship",
      shareTitle: "A track for your circle", chooseTrack: "Choose a track", replaceTrack: "Choose another track", chooseHint: "Choose a recording in Discover. Your history is never shared automatically.", note: "What caught your attention? (optional)", notePlaceholder: "Tell them why it is worth hearing…", share: "Share with friends", shareHint: "This text stays in Shared discoveries, separate from the player's public comments.", shareEmpty: "Add or accept a friend before sharing. Your selected track stays here while this account is open.", shared: "Discovery shared with your friends.", noPosts: "Your next discovery might come from a friend.", noPostsHint: "When someone in your circle shares a track, it appears here. You can start with a discovery of your own.", play: "Listen to this track", opening: "Opening track…", opened: "Track opened in the player.", source: "Track source", noSource: "No source link", sharedBy: "Shared by", delete: "Delete discovery", deleteTitle: "Delete this discovery?", deleteHint: "It will disappear for you and your friends.", deleted: "Discovery deleted.", report: "Report", block: "Block person", working: "Please wait…", error: "Could not finish right now. Try again; your changes remain here.", loginError: "Your session needs to be renewed. Sign in again.", setupError: "Friends is not available in this version yet. Try again later.", conflictError: "This request changed. Refresh to see its current state.", limitError: "Too many actions today. Try again later.", invalidName: "Enter a name of up to 80 characters, without an email.", invalidTrack: "Choose a track with an artist and title before sharing.", trackUnavailable: "This recording could not open right now. Its source link is still available.", notFound: "This person or discovery is unavailable. Refresh Friends."
    },
    es: {
      title: "Amigos", kicker: "LA MÚSICA TAMBIÉN ACERCA", intro: "Personas de tu radar. Descubrimientos para escuchar juntos.", audience: "Amigos aceptados", privacy: "Tu perfil público y tu biblioteca mantienen sus opciones de privacidad actuales.", messages: "Conversaciones", talk: "Conversar", feed: "Descubrimientos compartidos", people: "Personas", refresh: "Actualizar", loading: "Buscando tu círculo…", retry: "Reintentar", login: "Entra para encontrar a tus amigos", loginHint: "Usa tu cuenta online para enviar solicitudes y compartir temas. Entrar no publica nada.", signIn: "Entrar en mi cuenta",
      identityTitle: "¿Cómo te conocerán tus amigos?", identityHint: "Tu nombre elegido y el @usuario del perfil, si existe, aparecen en solicitudes y descubrimientos. Tu foto, email, biblioteca e historial no se comparten aquí.", name: "Nombre para amigos", handle: "Usuario de tu perfil", handleHint: "Es tu usuario actual; cámbialo en el editor de Perfil.", identitySave: "Usar este nombre con amigos", identityEdit: "Cambiar mi nombre para amigos", identitySaved: "Nombre para amigos guardado.", actor: "Apareces como", identityNeeded: "Elige tu nombre para amigos antes de enviar solicitudes o compartir.", incoming: "Solicitudes recibidas", outgoing: "Solicitudes enviadas", friends: "Tus amigos", noneIncoming: "Todavía no hay solicitudes recibidas.", noneOutgoing: "Ninguna solicitud espera respuesta.", noneFriends: "Tu círculo empieza con una persona. Encuentra a alguien o crea una invitación privada.", accept: "Aceptar", decline: "Rechazar", cancelRequest: "Cancelar solicitud", remove: "Quitar amigo", accepted: "Amigos", pending: "Solicitud enviada", request: "Añadir amigo",
      find: "Encontrar personas", searchLabel: "Nombre o usuario público", searchHint: "Solo aparecen quienes permitieron que se les encuentre por su perfil público. Los perfiles privados usan una invitación.", search: "Buscar", noResults: "Ninguna persona disponible coincide con la búsqueda.", searchMin: "Escribe al menos 2 caracteres.", results: "Resultados para", searching: "Buscando personas…", inviteTitle: "Invitación privada", inviteHint: "Invita a alguien sin hacer tu perfil buscable. Abrir el enlace no crea una amistad; esa persona aún envía una solicitud y tú decides.", createInvite: "Crear enlace de invitación", inviteReady: "Tu enlace privado está listo.", inviteLink: "Enlace de invitación privada", copy: "Copiar enlace", copied: "Enlace copiado.", manualCopy: "No se pudo copiar automáticamente. Selecciona el enlace de arriba y cópialo.", expires: "Válido hasta", revoke: "Revocar invitación", activeInvite: "Invitación activa", noInvites: "No hay invitaciones activas.", inviteOpened: "Recibiste una invitación de", invitePreview: "Comprobando invitación…", inviteUnavailable: "Esta invitación no está disponible. Puede haber caducado o sido revocada.", previewAgain: "Comprobar invitación de nuevo", inviteLogin: "Entra para revisar esta invitación privada. Abrirla no acepta una amistad.",
      requestTitle: "¿Enviar una solicitud de amistad?", requestAudience: "Esta persona verá tu nombre para amigos. Solo después de aceptar podrán ver sus descubrimientos compartidos.", sendRequest: "Enviar solicitud", requestSent: "Solicitud enviada. Espera la aceptación.", acceptedMessage: "Solicitud aceptada.", declinedMessage: "Solicitud rechazada.", canceledMessage: "Solicitud cancelada.", removeTitle: "¿Quitar esta amistad?", removeHint: "Dejarán de ver los descubrimientos compartidos de la otra persona. Se eliminarán la conversación y sus mensajes.", removedMessage: "Amistad eliminada.", cancel: "Cancelar", confirmRemove: "Quitar amistad", shareTitle: "Un tema para tu círculo", chooseTrack: "Elegir un tema", replaceTrack: "Elegir otro tema", chooseHint: "Elige una grabación en Descubrir. Tu historial nunca se comparte automáticamente.", note: "¿Qué te llamó la atención? (opcional)", notePlaceholder: "Cuenta por qué vale la pena escucharlo…", share: "Compartir con amigos", shareHint: "Este texto queda en Descubrimientos compartidos, separado de los comentarios públicos del reproductor.", shareEmpty: "Añade o acepta a un amigo antes de compartir. Tu tema elegido queda aquí mientras esta cuenta esté abierta.", shared: "Descubrimiento compartido con tus amigos.", noPosts: "Tu próximo descubrimiento puede venir de un amigo.", noPostsHint: "Cuando alguien de tu círculo comparte un tema, aparece aquí. También puedes empezar con un descubrimiento tuyo.", play: "Escuchar este tema", opening: "Abriendo tema…", opened: "Tema abierto en el reproductor.", source: "Fuente del tema", noSource: "Sin enlace de origen", sharedBy: "Compartido por", delete: "Eliminar descubrimiento", deleteTitle: "¿Eliminar este descubrimiento?", deleteHint: "Dejará de aparecer para ti y tus amigos.", deleted: "Descubrimiento eliminado.", report: "Denunciar", block: "Bloquear persona", working: "Espera…", error: "No se pudo completar ahora. Reintenta; tus cambios siguen aquí.", loginError: "Tu sesión necesita renovarse. Entra de nuevo.", setupError: "Amigos todavía no está disponible en esta versión. Inténtalo más tarde.", conflictError: "Esta solicitud cambió. Actualiza para comprobar su estado.", limitError: "Demasiadas acciones hoy. Inténtalo más tarde.", invalidName: "Escribe un nombre de hasta 80 caracteres, sin email.", invalidTrack: "Elige un tema con artista y título antes de compartir.", trackUnavailable: "No se pudo abrir esta grabación ahora. Su enlace de origen sigue disponible.", notFound: "Esta persona o descubrimiento no está disponible. Actualiza Amigos."
    }
  };
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const safeUrl = value => { try { const url = new URL(String(value || "")); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : ""; } catch (_) { return ""; } };
  const safeName = value => { const text = String(value || "").trim().slice(0, 80); return /[@\u0000-\u001f\u007f]/.test(text) ? "" : text; };
  const safeHandle = value => /^[a-z0-9][a-z0-9_]{2,29}$/.test(String(value || "")) ? value : "";
  const newRequestId = () => scope.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => { const n = Math.floor(Math.random() * 16); return (char === "x" ? n : (n & 3) | 8).toString(16); });
  function cleanTrack(track) {
    if (!track || typeof track !== "object") return null;
    const artist = String(track.artist || "").trim(), title = String(track.title || track.song || "").trim();
    if (!artist || !title || artist.length > 160 || title.length > 220) return null;
    return { artist, title, style: String(track.style || "").slice(0, 100), ...(safeUrl(track.url) ? { url: safeUrl(track.url) } : {}), ...(track.catalogId ? { catalogId: String(track.catalogId).slice(0, 400) } : {}) };
  }
  function mount(root, adapter = {}) {
    if (!root || root.dataset.friendsMounted) return null;
    root.dataset.friendsMounted = "true"; root.classList.add("sonic-friends");
    let epoch = 0, overviewSequence = 0, feedSequence = 0, searchSequence = 0, inviteSequence = 0, destroyed = false, focusMemory = null;
    const accountKey = () => String(adapter.getSessionKey?.() || "");
    const language = () => copy[adapter.getLanguage?.()] ? adapter.getLanguage() : "pt";
    const t = () => copy[language()];
    const freshState = account => ({ account, active: false, view: "feed", overview: null, overviewBusy: false, overviewError: "", feed: [], feedLoaded: false, feedBusy: false, feedError: "", searchQuery: "", searched: "", people: [], searchBusy: false, searchError: "", mutation: "", status: "", error: "", identityEditing: false, identityDraft: "", identityDirty: false, intent: null, invite: null, latestInvite: null, inviteRequestId: "", composer: { track: null, text: "", requestId: "" }, opening: "" });
    let state = freshState(accountKey()), playbackSequence = 0, openedPostId = "";
    const messageRoot = document.createElement("section");
    const messageController = scope.SonicFriendMessages?.mount(messageRoot, {
      ...adapter,
      onPeople: () => { state.view = "people"; render(); },
      onAccessRevoked: () => refresh()
    });
    const canMessage = () => Boolean(messageController && scope.SonicReleaseFlags?.friendMessages === true);
    const me = () => state.overview?.me || {};
    const enabled = () => me().enabled === true;
    const ownIdentity = () => me().identity || {};
    const current = (account, generation) => !destroyed && state.account === account && account === accountKey() && generation === epoch;
    const errorText = error => {
      const code = String(error?.code || error?.message || "");
      if (code === "login_required") return t().loginError;
      if (code === "friends_identity_required") return t().identityNeeded;
      if (code === "friends_setup_required") return t().setupError;
      if (["request_conflict", "relationship_changed"].includes(code)) return t().conflictError;
      if (code === "invite_not_found") return t().inviteUnavailable;
      if (["person_not_found", "relationship_not_found", "post_not_found"].includes(code)) return t().notFound;
      if (["daily_music_api_limit_reached", "friends_limit_reached"].includes(code)) return t().limitError;
      if (code === "invalid_settings") return t().invalidName;
      if (code === "invalid_track") return t().invalidTrack;
      return t().error;
    };
    async function api(action, payload = {}, method = "GET") {
      if (typeof adapter.request !== "function") throw new Error("friends_unavailable");
      const response = await adapter.request({ action, method, ...payload });
      if (response?.ok !== true) throw Object.assign(new Error("friends_unavailable"), { code: response?.error || "friends_unavailable" });
      return response;
    }
    function sessionChanged(reload = true) {
      const next = accountKey();
      if (state.account === next) return false;
      const active = state.active; epoch++; playbackSequence++; openedPostId = ""; focusMemory = null; state = freshState(next); state.active = active; messageController?.reset(); render();
      if (reload && active && next) void refresh();
      return true;
    }
    async function loadOverview() {
      if (!state.account) return;
      const account = state.account, generation = epoch, sequence = ++overviewSequence;
      state.overviewBusy = true; state.overviewError = ""; render();
      try {
        const payload = await api("overview");
        if (!current(account, generation) || sequence !== overviewSequence) return;
        if (typeof payload.me?.enabled !== "boolean" || !payload.me.identity?.id) throw new Error("friends_unavailable");
        state.overview = { me: payload.me, friends: (Array.isArray(payload.friends) ? payload.friends : []).filter(person => person?.id), incoming: (Array.isArray(payload.incoming) ? payload.incoming : []).filter(row => row?.id && row.person?.id), outgoing: (Array.isArray(payload.outgoing) ? payload.outgoing : []).filter(row => row?.id && row.person?.id), invites: (Array.isArray(payload.invites) ? payload.invites : []).filter(invite => invite?.id) };
        messageController?.setFriends(state.overview.friends);
        if (!state.identityDirty) state.identityDraft = safeName(payload.me?.identity?.displayName);
      } catch (error) { if (current(account, generation) && sequence === overviewSequence) state.overviewError = errorText(error); }
      finally { if (current(account, generation) && sequence === overviewSequence) { state.overviewBusy = false; render(); } else sessionChanged(); }
    }
    async function loadFeed() {
      if (!state.account) return;
      const account = state.account, generation = epoch, sequence = ++feedSequence;
      state.feedBusy = true; state.feedError = ""; render();
      try {
        const payload = await api("feed");
        if (!current(account, generation) || sequence !== feedSequence) return;
        state.feed = Array.isArray(payload.posts) ? payload.posts : []; state.feedLoaded = true;
      } catch (error) { if (current(account, generation) && sequence === feedSequence) state.feedError = errorText(error); }
      finally { if (current(account, generation) && sequence === feedSequence) { state.feedBusy = false; render(); } else sessionChanged(); }
    }
    async function refresh() { sessionChanged(false); if (!state.account) { render(); return; } await Promise.allSettled([loadOverview(), loadFeed()]); }
    async function search() {
      if (sessionChanged() || !state.account || state.searchBusy) return;
      const query = state.searchQuery.trim();
      if (query.length < 2) { state.searchError = t().searchMin; render(); return; }
      const account = state.account, generation = epoch, sequence = ++searchSequence;
      focusMemory = { id: "friendsSearch" };
      state.searchBusy = true; state.searchError = ""; state.people = []; render();
      try {
        const response = await api("search", { q: query });
        if (!current(account, generation) || sequence !== searchSequence || query !== state.searchQuery.trim()) return;
        state.people = (Array.isArray(response.people) ? response.people : []).filter(person => person.id && person.id !== ownIdentity().id);
        state.searched = query;
      } catch (error) { if (current(account, generation) && sequence === searchSequence) state.searchError = errorText(error); }
      finally { if (current(account, generation) && sequence === searchSequence) { state.searchBusy = false; render(); } else sessionChanged(); }
    }
    async function previewInvite(token) {
      if (!state.account || !token) return;
      const account = state.account, generation = epoch, sequence = ++inviteSequence;
      state.invite = { token, busy: true, error: "", person: null }; render();
      try {
        const payload = await api("invite-preview", { token }, "POST");
        if (!current(account, generation) || sequence !== inviteSequence) return;
        state.invite = { token, busy: false, error: "", person: payload.person || null, relationship: payload.relationship || "none", relationshipId: payload.relationshipId || "" };
      } catch (error) { if (current(account, generation) && sequence === inviteSequence) state.invite = { token, busy: false, error: errorText(error), person: null }; }
      finally { if (current(account, generation) && sequence === inviteSequence) render(); else sessionChanged(); }
    }
    async function mutate(action, payload, success, complete) {
      if (sessionChanged() || !state.account || state.mutation) return;
      const account = state.account, generation = epoch;
      searchSequence++; state.searchBusy = false;
      state.mutation = action; state.error = ""; state.status = ""; render();
      try {
        const result = await api(action, payload, "POST");
        if (!current(account, generation)) return;
        complete?.(result); state.status = t()[typeof success === "function" ? success(result) : success] || ""; state.intent = null;
        await refresh();
        if (current(account, generation) && state.searched) await search();
        if (current(account, generation) && state.invite?.token) await previewInvite(state.invite.token);
      } catch (error) { if (current(account, generation)) state.error = errorText(error); }
      finally { if (current(account, generation)) { state.mutation = ""; render(); } else sessionChanged(); }
    }
    function compose(track) {
      sessionChanged();
      const next = cleanTrack(track);
      if (!next) { state.error = t().invalidTrack; render(); return false; }
      if (JSON.stringify(next) !== JSON.stringify(state.composer.track)) state.composer = { track: next, text: "", requestId: "" };
      state.view = "feed"; render(); root.querySelector("#friendsNote")?.focus({ preventScroll: true }); return true;
    }
    function identity(person = {}) {
      const name = safeName(person.displayName) || "Sonic listener", handle = safeHandle(person.username);
      return `<span class="friends-avatar" aria-hidden="true">${escape([...name][0] || "S")}</span><span class="friends-person-name"><strong>${escape(name)}</strong>${handle ? `<small>@${escape(handle)}</small>` : ""}</span>`;
    }
    const button = (action, label, attributes = "", extra = "") => `<button type="button" data-friends-action="${action}" class="friends-button ${extra}" ${state.mutation ? "disabled" : ""} ${attributes}>${escape(label)}</button>`;
    function relationFor(person) {
      const id = person.id, overview = state.overview;
      const friend = overview?.friends.find(row => row.id === id);
      if (friend) return { status: "accepted", id: friend.relationshipId };
      for (const kind of ["incoming", "outgoing"]) {
        const request = overview?.[kind].find(row => row.person?.id === id);
        if (request) return { status: kind, id: request.id };
      }
      return { status: person.relationship || "none", id: person.relationshipId || "" };
    }
    function applyRelationship(person, result = {}, blocked = false) {
      const status = result.relationship || "none", relationshipId = result.relationshipId || "";
      if (state.overview) {
        state.overview.friends = state.overview.friends.filter(row => row.id !== person.id);
        for (const kind of ["incoming", "outgoing"]) state.overview[kind] = state.overview[kind].filter(row => row.person.id !== person.id);
        if (!blocked && status === "accepted") state.overview.friends.push({ ...person, relationshipId });
        if (!blocked && ["incoming", "outgoing"].includes(status)) state.overview[status].push({ id: relationshipId, person });
      }
      messageController?.setFriends(state.overview?.friends || []);
      if (blocked || status !== "accepted") state.feed = state.feed.filter(post => post.author?.id !== person.id);
      state.people = blocked ? state.people.filter(row => row.id !== person.id) : state.people.map(row => row.id === person.id ? { ...row, relationship: status, relationshipId } : row);
      if (state.invite?.person?.id === person.id) {
        if (blocked) state.invite = null;
        else { state.invite.relationship = status; state.invite.relationshipId = relationshipId; }
      }
    }
    function personCard(person, kind, relationshipId = "", inviteToken = "") {
      const attrs = `data-user-id="${escape(person.id)}" data-relationship-id="${escape(relationshipId)}"`;
      const controls = kind === "incoming" ? button("accept", t().accept, attrs, "primary") + button("decline", t().decline, attrs) :
        kind === "outgoing" ? button("cancel-request", t().cancelRequest, attrs) : kind === "accepted" ? (canMessage() ? button("talk", t().talk, attrs, "primary") : "") + button("remove", t().remove, attrs, "quiet") :
          button("request", t().request, `data-user-id="${escape(person.id)}" ${inviteToken ? 'data-from-invite="true"' : ""}`, "primary");
      return `<li class="friends-person"><div class="friends-person-identity">${identity(person)}</div><div class="friends-person-actions">${enabled() ? controls : `<p class="friends-muted">${t().identityNeeded}</p>`}</div></li>`;
    }
    function date(value) { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? "" : new Intl.DateTimeFormat({ pt: "pt-BR", en: "en-GB", es: "es-ES" }[language()], { dateStyle: "medium" }).format(parsed); }
    function renderIdentity() {
      const person = ownIdentity();
      if (!state.overview) return "";
      if (enabled() && !state.identityEditing) return `<section class="friends-own-identity"><div><p class="friends-eyebrow">${t().actor}</p><div class="friends-person-identity">${identity(person)}</div></div><div><p class="friends-audience">${t().audience}</p>${button("edit-identity", t().identityEdit, "", "quiet")}</div></section>`;
      return `<section class="friends-setup" aria-labelledby="friendsIdentityTitle"><div><p class="friends-eyebrow">${t().actor}</p><h4 id="friendsIdentityTitle">${t().identityTitle}</h4><p class="friends-muted">${t().identityHint}</p></div><form data-friends-form="identity"><label for="friendsName">${t().name}</label><input id="friendsName" name="friendsName" maxlength="80" required autocomplete="nickname" value="${escape(state.identityDraft)}" ${state.mutation ? "disabled" : ""}><label for="friendsHandle">${t().handle}</label><input id="friendsHandle" value="${escape(safeHandle(person.username))}" readonly aria-describedby="friendsHandleHint"><p id="friendsHandleHint" class="friends-help">${t().handleHint}</p><div class="friends-identity-preview"><span id="friendsIdentityPreview">${escape(safeName(state.identityDraft) || t().name)}</span>${safeHandle(person.username) ? `<span>@${escape(safeHandle(person.username))}</span>` : ""}<span class="friends-audience">${t().audience}</span></div><div class="friends-actions"><button class="friends-button primary" type="submit" ${state.mutation ? "disabled" : ""}>${state.mutation === "settings" ? t().working : t().identitySave}</button>${enabled() ? button("cancel-identity", t().cancel) : ""}</div></form></section>`;
    }
    function renderIntent() {
      const intent = state.intent; if (!intent) return "";
      const request = intent.kind === "request", removing = intent.kind === "remove";
      return `<section class="friends-confirm" aria-labelledby="friendsConfirmTitle"><h4 id="friendsConfirmTitle">${request ? t().requestTitle : removing ? t().removeTitle : t().deleteTitle}</h4>${intent.person ? `<div class="friends-person-identity">${identity(intent.person)}</div>` : `<p class="friends-track-title">${escape(intent.post.track?.artist)} — ${escape(intent.post.track?.title)}</p>`}<p>${request ? t().requestAudience : removing ? t().removeHint : t().deleteHint}</p>${request ? `<div class="friends-actor-preview"><span>${t().actor}</span><strong>${escape(safeName(ownIdentity().displayName))}</strong>${safeHandle(ownIdentity().username) ? `<span>@${escape(safeHandle(ownIdentity().username))}</span>` : ""}<span class="friends-audience">${t().audience}</span></div>` : ""}<div class="friends-actions">${button("confirm", request ? t().sendRequest : removing ? t().confirmRemove : t().delete, 'data-friends-confirm="true"', request ? "primary" : "danger")}${button("cancel-intent", t().cancel)}</div></section>`;
    }
    function renderPeople() {
      const overview = state.overview;
      if (!overview) return "";
      const groups = ["incoming", "outgoing", "friends"].map(kind => {
        const rows = overview[kind];
        return `<section class="friends-section"><div class="friends-section-heading"><h4>${t()[kind]}</h4><span class="friends-count">${rows.length}</span></div>${rows.length ? `<ul class="friends-people-list">${rows.map(row => personCard(kind === "friends" ? row : row.person, kind === "friends" ? "accepted" : kind, kind === "friends" ? row.relationshipId : row.id)).join("")}</ul>` : `<p class="friends-muted">${t()[{ incoming: "noneIncoming", outgoing: "noneOutgoing", friends: "noneFriends" }[kind]]}</p>`}</section>`;
      }).join("");
      const invite = state.invite;
      const preview = invite ? `<section class="friends-section friends-received-invite"><h4>${t().inviteTitle}</h4>${invite.busy ? `<p role="status">${t().invitePreview}</p>` : invite.person ? `<p class="friends-muted">${t().inviteOpened}</p><ul class="friends-people-list">${personCard({ ...invite.person, relationship: invite.relationship, relationshipId: invite.relationshipId }, relationFor({ ...invite.person, relationship: invite.relationship }).status, invite.relationshipId, invite.token)}</ul>` : `<p role="alert">${escape(invite.error || t().inviteUnavailable)}</p>${button("retry-invite", t().previewAgain)}`}</section>` : "";
      const searchResults = state.searchBusy ? `<p role="status">${t().searching}</p>` : state.searchError ? `<p role="alert">${escape(state.searchError)}</p>` : state.searched ? `<p class="friends-help">${t().results} “${escape(state.searched)}”</p>${state.people.length ? `<ul class="friends-people-list">${state.people.map(person => { const relation = relationFor(person); return personCard(person, relation.status, relation.id); }).join("")}</ul>` : `<p class="friends-muted">${t().noResults}</p>`}` : "";
      const latest = state.latestInvite;
      return `${preview}${groups}<section class="friends-section"><h4>${t().find}</h4><form class="friends-search" data-friends-form="search"><label for="friendsSearch">${t().searchLabel}</label><div><input id="friendsSearch" type="search" value="${escape(state.searchQuery)}" minlength="2" maxlength="80" aria-describedby="friendsSearchHint"><button class="friends-button" type="submit" ${state.searchBusy ? "disabled" : ""}>${t().search}</button></div><p id="friendsSearchHint" class="friends-help">${t().searchHint}</p></form><div id="friendsSearchResults">${searchResults}</div></section><section class="friends-section friends-invites"><h4>${t().inviteTitle}</h4><p class="friends-muted">${t().inviteHint}</p>${enabled() ? button("create-invite", t().createInvite) : `<p class="friends-help">${t().identityNeeded}</p>`}${latest ? `<div class="friends-invite-link"><label for="friendsInviteLink">${t().inviteLink}</label><input id="friendsInviteLink" type="url" readonly value="${escape(latest.url)}"><p class="friends-help">${t().expires} ${escape(date(latest.expiresAt))}</p>${button("copy-invite", t().copy)}</div>` : ""}<ul class="friends-invite-list">${overview.invites.map(invite => `<li><span>${t().activeInvite}<small>${t().expires} ${escape(date(invite.expiresAt))}</small></span>${button("revoke-invite", t().revoke, `data-invite-id="${escape(invite.id)}"`, "quiet")}</li>`).join("")}</ul></section>`;
    }
    function renderComposer() {
      const track = state.composer.track;
      if (!enabled()) return "";
      return `<section class="friends-composer" aria-labelledby="friendsComposerTitle"><div class="friends-section-heading"><h4 id="friendsComposerTitle">${t().shareTitle}</h4><span class="friends-audience">${t().audience}</span></div><p class="friends-help">${t().actor} <strong>${escape(safeName(ownIdentity().displayName))}</strong>${safeHandle(ownIdentity().username) ? `<span>@${escape(safeHandle(ownIdentity().username))}</span>` : ""}</p>${track ? `<div class="friends-chosen-track"><p>${escape(track.artist)}</p><h5>${escape(track.title)}</h5>${track.style ? `<span>${escape(track.style)}</span>` : ""}</div>${button("choose-track", t().replaceTrack, "", "quiet")}<form data-friends-form="share"><label for="friendsNote">${t().note}</label><textarea id="friendsNote" maxlength="280" rows="3" placeholder="${t().notePlaceholder}" ${state.mutation ? "disabled" : ""}>${escape(state.composer.text)}</textarea><p class="friends-help friends-note-count"><span id="friendsNoteCount">${[...state.composer.text].length}</span>/280</p><p class="friends-help">${t().shareHint}</p>${!state.overview.friends.length ? `<p class="friends-muted">${t().shareEmpty}</p>` : ""}<button class="friends-button primary" type="submit" ${state.mutation || !state.overview.friends.length ? "disabled" : ""}>${state.mutation === "share-track" ? t().working : t().share}</button></form>` : `<p class="friends-muted">${t().chooseHint}</p>${button("choose-track", t().chooseTrack, "", "primary")}`}</section>`;
    }
    function renderFeed() {
      const body = state.feedError ? `<div class="friends-empty"><p role="alert">${escape(state.feedError)}</p>${button("retry-feed", t().retry)}</div>` : state.feedBusy && !state.feedLoaded ? `<p role="status" class="friends-empty">${t().loading}</p>` : !state.feed.length ? `<div class="friends-empty"><span class="friends-empty-mark" aria-hidden="true">↗</span><h4>${t().noPosts}</h4><p>${t().noPostsHint}</p>${button("people", t().find)}</div>` : `<ol class="friends-feed">${state.feed.map(post => {
        const own = post.mine === true && post.author?.id === ownIdentity().id;
        const track = cleanTrack(post.track), attrs = `data-post-id="${escape(post.id)}"`;
        return `<li><article class="friends-post"><div class="friends-post-author"><div class="friends-person-identity">${identity(post.author)}</div><time datetime="${escape(post.createdAt || "")}">${escape(date(post.createdAt))}</time></div><p class="friends-audience">${t().audience}</p><div class="friends-post-track"><p>${escape(track?.artist || "")}</p><h4>${escape(track?.title || t().invalidTrack)}</h4>${track?.style ? `<span>${escape(track.style)}</span>` : ""}</div>${post.text ? `<p class="friends-post-note">${escape(post.text)}</p>` : ""}<div class="friends-post-listen">${track ? button("play", state.opening === post.id ? t().opening : t().play, `${attrs} ${state.opening ? "disabled" : ""}`, "primary") : ""}${track?.url ? `<a class="friends-source" href="${escape(track.url)}" target="_blank" rel="noopener noreferrer">${t().source} ↗</a>` : `<span class="friends-help">${t().noSource}</span>`}</div><div class="friends-post-tools">${own ? button("delete-post", t().delete, attrs, "quiet") : `${typeof adapter.onReport === "function" ? button("report", t().report, attrs, "quiet") : ""}${typeof adapter.onBlock === "function" ? button("block", t().block, attrs, "quiet") : ""}`}</div></article></li>`;
      }).join("")}</ol>`;
      return `${renderComposer()}<section aria-labelledby="friendsFeedTitle"><div class="friends-section-heading"><h4 id="friendsFeedTitle">${t().feed}</h4>${button("retry-feed", t().refresh, "", "quiet")}</div>${body}</section>`;
    }
    function render() {
      if (destroyed) return;
      if (root.contains(document.activeElement)) focusMemory = focusDescription(document.activeElement) || focusMemory;
      const messageFocus = messageRoot.contains(document.activeElement) ? document.activeElement : null;
      root.dataset.messagesEnabled = String(canMessage());
      root.dataset.friendsView = state.view;
      root.setAttribute("aria-busy", String(state.overviewBusy && !state.overview));
      root.innerHTML = `<header class="friends-header"><div><p class="friends-eyebrow">${t().kicker}</p><h3 tabindex="-1" id="friendsTitle">${t().title}</h3><p>${t().intro}</p></div><svg viewBox="0 0 96 72" fill="none" aria-hidden="true"><path d="M23 44 48 22 75 46M23 44h52"/><circle cx="23" cy="44" r="11"/><circle cx="48" cy="22" r="11"/><circle cx="75" cy="46" r="11"/></svg></header><p class="friends-privacy">${t().privacy}</p><div class="friends-feedback" tabindex="-1" role="${state.error ? "alert" : "status"}" aria-live="polite">${escape(state.error || state.status)}</div>${!state.account ? `<section class="friends-empty"><h4>${t().login}</h4><p>${state.invite?.token ? t().inviteLogin : t().loginHint}</p>${button("sign-in", t().signIn, "", "primary")}</section>` : `${state.overviewError ? `<div class="friends-empty"><p role="alert">${escape(state.overviewError)}</p>${button("refresh", t().retry)}</div>` : ""}${!state.overview ? state.overviewBusy ? `<p role="status" class="friends-empty">${t().loading}</p>` : "" : `${renderIdentity()}${renderIntent()}<nav class="friends-views" aria-label="${t().title}"><button type="button" data-friends-action="feed" aria-pressed="${state.view === "feed"}">${t().feed}</button><button type="button" data-friends-action="people" aria-pressed="${state.view === "people"}">${t().people}${state.overview.incoming.length ? ` <span>${state.overview.incoming.length}</span>` : ""}</button>${canMessage() ? `<button type="button" data-friends-action="messages" aria-pressed="${state.view === "messages"}">${t().messages}</button>` : ""}</nav><div class="friends-columns"><div class="friends-people-pane" data-friends-pane="people">${renderPeople()}</div><div class="friends-feed-pane" data-friends-pane="feed">${renderFeed()}</div></div>`}`}`;
      messageRoot.hidden = state.view !== "messages" || !canMessage() || !state.account || !enabled();
      root.append(messageRoot);
      if (messageFocus && !messageRoot.hidden && messageRoot.contains(messageFocus)) { messageFocus.focus({ preventScroll: true }); return; }
      const focused = focusControl(focusMemory);
      if (focused) focused.focus({ preventScroll: true });
      else if (focusMemory && !state.mutation && state.status) root.querySelector(".friends-feedback")?.focus({ preventScroll: true });
    }
    function focusDescription(element) {
      if (element?.id) return { id: element.id };
      const action = element?.dataset?.friendsAction;
      return action ? { action, userId: element.dataset.userId || "", postId: element.dataset.postId || "", inviteId: element.dataset.inviteId || "", relationshipId: element.dataset.relationshipId || "" } : null;
    }
    function focusControl(description) {
      if (!description) return null;
      if (description.id) return root.querySelector(`#${description.id}`);
      return [...root.querySelectorAll("[data-friends-action]")].find(element => !element.disabled && element.getClientRects().length && element.dataset.friendsAction === description.action && ["userId", "postId", "inviteId", "relationshipId"].every(key => (element.dataset[key] || "") === description[key]));
    }
    function cancelIntent() {
      if (!state.intent || state.mutation) return;
      const origin = state.intent.origin; state.intent = null; render();
      focusMemory = origin; focusControl(origin)?.focus();
    }
    function showIntent(intent, origin) {
      state.intent = { ...intent, origin: focusDescription(origin) }; render();
      root.querySelector(".friends-confirm")?.scrollIntoView({ block: "center", behavior: "auto" });
      root.querySelector("[data-friends-confirm]")?.focus({ preventScroll: true });
    }
    function findPerson(id) {
      return [...(state.overview?.friends || []), ...(state.overview?.incoming || []).map(row => row.person), ...(state.overview?.outgoing || []).map(row => row.person), ...state.people, state.invite?.person].find(person => person?.id === id);
    }
    async function onClick(event) {
      const target = event.target.closest("[data-friends-action]");
      if (!target || !root.contains(target) || target.disabled || sessionChanged()) return;
      const action = target.dataset.friendsAction;
      if (action === "sign-in") { try { await adapter.signIn?.({ inviteToken: state.invite?.token || "", composeTrack: state.composer.track }); } catch (_) { state.error = t().error; render(); } return; }
      if (["people", "feed", "messages"].includes(action)) { if (action === "messages" && !canMessage()) return; state.view = action; render(); if (action === "messages") void messageController.refresh(); return; }
      if (action === "talk" && canMessage() && enabled()) { state.view = "messages"; render(); messageController.choose(target.dataset.relationshipId); return; }
      if (action === "refresh") { await refresh(); if (state.view === "messages") await messageController?.refresh(); return; }
      if (action === "retry-feed") { await loadFeed(); return; }
      if (action === "edit-identity") { state.identityEditing = true; state.identityDraft = safeName(ownIdentity().displayName); render(); root.querySelector("#friendsName")?.focus(); return; }
      if (action === "cancel-identity") { state.identityEditing = false; state.identityDirty = false; state.identityDraft = safeName(ownIdentity().displayName); render(); return; }
      if (action === "retry-invite") { await previewInvite(state.invite?.token); return; }
      if (action === "choose-track") {
        const account = state.account, generation = epoch;
        try { const track = await adapter.chooseTrack?.({ replace: Boolean(state.composer.track), currentTrack: cleanTrack(state.composer.track) }); if (track && current(account, generation)) compose(track); }
        catch (_) { if (current(account, generation)) { state.error = t().error; render(); } }
        return;
      }
      if (action === "create-invite") {
        if (!enabled()) return;
        state.inviteRequestId ||= newRequestId();
        await mutate("create-invite", { clientRequestId: state.inviteRequestId }, "inviteReady", result => {
          const url = safeUrl(adapter.makeInviteUrl?.(result.invite?.token));
          if (!url) throw new Error("friends_unavailable");
          state.latestInvite = { ...result.invite, url }; state.inviteRequestId = "";
        }); return;
      }
      if (action === "copy-invite") {
        try { await scope.navigator.clipboard.writeText(state.latestInvite.url); state.status = t().copied; }
        catch (_) { state.status = t().manualCopy; }
        render(); root.querySelector("#friendsInviteLink")?.select(); return;
      }
      if (action === "revoke-invite") {
        await mutate("revoke-invite", { inviteId: target.dataset.inviteId }, "", () => { if (state.latestInvite?.id === target.dataset.inviteId) state.latestInvite = null; }); return;
      }
      if (action === "cancel-intent") { cancelIntent(); return; }
      if (action === "confirm") {
        const intent = state.intent; if (!intent || !enabled()) return;
        if (intent.kind === "request") await mutate("request", { userId: intent.person.id, ...(intent.inviteToken ? { inviteToken: intent.inviteToken } : {}), clientRequestId: intent.requestId }, result => result.relationship === "outgoing" ? "requestSent" : result.relationship === "accepted" ? "acceptedMessage" : "conflictError", result => applyRelationship(intent.person, result));
        if (intent.kind === "remove") await mutate("remove", { userId: intent.person.id, relationshipId: intent.relationshipId }, "removedMessage", result => applyRelationship(intent.person, result));
        if (intent.kind === "delete") await mutate("delete-post", { postId: intent.post.id }, "deleted", () => { state.feed = state.feed.filter(post => post.id !== intent.post.id); });
        return;
      }
      const person = findPerson(target.dataset.userId);
      if (["request", "remove"].includes(action) && person && enabled()) {
        showIntent({ kind: action, person, relationshipId: target.dataset.relationshipId, inviteToken: target.dataset.fromInvite ? state.invite?.token : "", requestId: newRequestId() }, target); return;
      }
      if (["accept", "decline", "cancel-request"].includes(action) && person && enabled()) {
        const cancel = action === "cancel-request";
        await mutate(cancel ? "cancel" : "respond", { userId: person.id, relationshipId: target.dataset.relationshipId, ...(!cancel ? { decision: action === "accept" ? "accept" : "decline" } : {}) }, cancel ? "canceledMessage" : action === "accept" ? "acceptedMessage" : "declinedMessage", result => applyRelationship(person, result)); return;
      }
      const post = state.feed.find(row => row.id === target.dataset.postId); if (!post) return;
      if (action === "delete-post" && post.mine === true && post.author?.id === ownIdentity().id) { showIntent({ kind: "delete", post }, target); return; }
      if (action === "play" && !state.opening) {
        const account = state.account, generation = epoch, playback = ++playbackSequence; openedPostId = ""; state.opening = post.id; state.status = ""; state.error = ""; render();
        try { const ready = await adapter.openTrack?.(post.track, { id: post.id }); if (current(account, generation) && playback === playbackSequence) { if (ready === true || ready?.ok === true) { openedPostId = post.id; state.status = t().opened; } else state.error = t().trackUnavailable; } }
        catch (_) { if (current(account, generation) && playback === playbackSequence) state.error = t().trackUnavailable; }
        finally { if (current(account, generation) && playback === playbackSequence) { state.opening = ""; render(); } else sessionChanged(); }
      }
      if (["block", "report"].includes(action) && post.author?.id !== ownIdentity().id) {
        const account = state.account, generation = epoch;
        try { const result = await (action === "block" ? adapter.onBlock?.(post.author) : adapter.onReport?.({ post, person: post.author })); if (current(account, generation) && (result === true || result?.ok === true)) { if (action === "block") { applyRelationship(post.author, { relationship: "none" }, true); render(); } await refresh(); } }
        catch (error) { if (current(account, generation)) { state.error = errorText(error); render(); } }
      }
    }
    function onInput(event) {
      if (event.target.id === "friendsSearch") {
        const query = event.target.value, changed = query.trim() !== state.searchQuery.trim();
        state.searchQuery = query;
        if (changed) {
          searchSequence++; state.searchBusy = false; state.searchError = ""; state.searched = ""; state.people = [];
          // Update only the results and submit control: replacing the input on
          // each keystroke would move its caret and interrupt ongoing editing.
          root.querySelector("#friendsSearchResults")?.replaceChildren();
          const submit = root.querySelector('[data-friends-form="search"] button');
          if (submit) submit.disabled = Boolean(state.mutation);
        }
      }
      if (event.target.id === "friendsName") { state.identityDraft = event.target.value; state.identityDirty = true; const preview = root.querySelector("#friendsIdentityPreview"); if (preview) preview.textContent = safeName(state.identityDraft) || t().name; }
      if (event.target.id === "friendsNote") { state.composer.text = event.target.value; state.composer.requestId = ""; const count = root.querySelector("#friendsNoteCount"); if (count) count.textContent = [...state.composer.text].length; }
    }
    async function onSubmit(event) {
      const form = event.target.closest("[data-friends-form]"); if (!form) return; event.preventDefault();
      if (sessionChanged() || state.mutation || !state.account) return;
      if (form.dataset.friendsForm === "search") { await search(); return; }
      if (form.dataset.friendsForm === "identity") {
        const name = state.identityDraft.trim();
        if (!name || [...name].length > 80 || !safeName(name)) { state.error = t().invalidName; render(); root.querySelector("#friendsName")?.focus(); return; }
        focusMemory = { id: "friendsName" };
        await mutate("settings", { displayName: name, username: safeHandle(ownIdentity().username) }, "identitySaved", result => { if (result.me?.enabled === true && result.me.identity?.id === ownIdentity().id) state.overview.me = result.me; state.identityDirty = false; state.identityEditing = false; }); return;
      }
      if (form.dataset.friendsForm === "share" && enabled() && state.overview?.friends.length) {
        const track = cleanTrack(state.composer.track); if (!track) { state.error = t().invalidTrack; render(); return; }
        focusMemory = { id: "friendsNote" };
        state.composer.requestId ||= newRequestId();
        await mutate("share-track", { track, text: state.composer.text.trim(), clientRequestId: state.composer.requestId }, "shared", () => { state.composer.text = ""; state.composer.requestId = ""; });
      }
    }
    const onSession = () => sessionChanged();
    const onLanguage = () => { messageController?.render(); render(); };
    const onKeydown = event => { if (event.key === "Escape" && state.intent && !state.mutation) { event.preventDefault(); cancelIntent(); } };
    root.addEventListener("click", onClick); root.addEventListener("input", onInput); root.addEventListener("submit", onSubmit);
    root.addEventListener("keydown", onKeydown);
    scope.addEventListener("sonic:profile-changed", onSession); scope.addEventListener("sonic:online-session-changed", onSession); scope.addEventListener("sonic:language-changed", onLanguage);
    render();
    return {
      async open(options = {}) { sessionChanged(false); state.active = true; if (options.directTrack && canMessage()) { state.view = "messages"; messageController.compose(cleanTrack(options.directTrack)); } if (options.composeTrack) compose(options.composeTrack); if (options.inviteToken) { state.invite = { token: String(options.inviteToken).slice(0, 512), busy: false }; state.view = "people"; } render(); await refresh(); if (state.account && state.invite?.token) await previewInvite(state.invite.token); },
      compose, refresh, sessionChanged,
      playbackUnavailable(postId) {
        if (sessionChanged() || !postId || (openedPostId !== postId && state.opening !== postId)) return;
        playbackSequence++; openedPostId = ""; state.opening = ""; state.status = ""; state.error = t().trackUnavailable; render();
      },
      destroy() { destroyed = true; epoch++; messageController?.destroy(); root.removeEventListener("click", onClick); root.removeEventListener("input", onInput); root.removeEventListener("submit", onSubmit); root.removeEventListener("keydown", onKeydown); scope.removeEventListener("sonic:profile-changed", onSession); scope.removeEventListener("sonic:online-session-changed", onSession); scope.removeEventListener("sonic:language-changed", onLanguage); root.replaceChildren(); delete root.dataset.friendsMounted; }
    };
  }
  const api = Object.freeze({ mount, cleanTrack });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else scope.SonicFriends = api;
})(typeof window !== "undefined" ? window : globalThis);

;
/* weekly-recommends */
(function installWeeklyRecommends(scope) {
  "use strict";
  const START = "2026-09-16", WEEK = 7 * 86400000;
  const startMs = Date.parse(`${START}T00:00:00Z`);
  const text = (pt, en, es) => ({ pt, en, es });
  const special = [
    { artist: "N3XU5", title: "Scanner Darkly", style: "dark_psy", tag: "Darkpsy / Forest", url: "https://moonkoradjirecords.bandcamp.com/track/n3xu5-scanner-darkly", note: text("O encontro entre as texturas forest e a atmosfera cyberpunk de Chrome.", "Forest textures meet the cyberpunk atmosphere of Chrome.", "Texturas forest y la atmósfera cyberpunk de Chrome."), releaseDate: "2026-02-12" },
    { artist: "Piazer & Creepy Deep", title: "Not A Lullaby", style: "dark_psy", tag: "Darkpsy / Night", url: "https://sangomarecs.bandcamp.com/track/not-a-lullaby", note: text("Uma escolha de Ode to the Abyss, compilação da Sangoma que explora a fronteira entre groove e escuridão.", "From Sangoma’s Ode to the Abyss, a compilation exploring the border between groove and darkness.", "De Ode to the Abyss de Sangoma, una compilación entre groove y oscuridad."), releaseDate: "2026-07-10" },
    { artist: "Arcek & Hyperactive 25", title: "Wicked Wicked Some People Saying Saying Saying Wicked", style: "hi_tech", tag: "Hi-Tech / Psycore", url: "https://multidimensionalmusic.bandcamp.com/track/arcek-hyperactive-25-wicked-wicked-some-people-saying-saying-saying-wicked", note: text("O lado Hi-Tech / Psycore do radar, com a dupla reunida no EP Hyzek.", "The Hi-Tech / Psycore side of the radar, from the duo’s Hyzek EP.", "El lado Hi-Tech / Psycore del radar, del EP Hyzek de la dupla."), releaseDate: "2026-03-11" },
    { artist: "Komfuzius", title: "Rotor Symphony", style: "hi_tech", tag: "Hi-Tech · 212 BPM", url: "https://osom-music.bandcamp.com/track/rotor-symphony-212bpm", note: text("O ponto de maior velocidade desta seleção: 212 BPM, no álbum The Renaissance.", "This selection’s fastest point: 212 BPM, from The Renaissance.", "El punto más veloz de esta selección: 212 BPM, de The Renaissance."), releaseDate: "2025-04-06" },
    { artist: "Tengri", title: "Ritual of Dust", style: "forest_psy", tag: "Forest", url: "https://beatspace-parvati.bandcamp.com/track/ritual-of-dust", note: text("A abertura de Gipsy Bag leva ao universo orgânico e atmosférico de Tengri, pela Parvati.", "Gipsy Bag’s opening track introduces Tengri’s organic, atmospheric world on Parvati.", "La apertura de Gipsy Bag presenta el universo orgánico y atmosférico de Tengri en Parvati."), releaseDate: "2026-03-13" },
    { artist: "Dylalien", title: "Portal Party Mix 5000", style: "forest_psy", tag: "Westpsy / Forest", url: "https://moonkoradjirecords.bandcamp.com/track/dylalien-portal-party-mix-5000", note: text("Uma entrada no psytrance pouco convencional de B. Whalian, do integrante do Fractal Cowboys.", "A doorway into the unconventional psytrance of B. Whalian, by the Fractal Cowboys member.", "Una entrada al psytrance poco convencional de B. Whalian, del integrante de Fractal Cowboys."), releaseDate: "2026-06-04" }
  ].map((track, i) => ({ ...track, id: `psy-radar-1:${i}` }));
  // Verified on the label's exact artist/title page on 2026-11-09. This adds a
  // source link without changing the immutable v1 selection or playback status.
  const verifiedEditionSources = Object.freeze({
    "ambient_techno:convextion|miranda": { artist: "Convextion", title: "Miranda", style: "ambient_techno", label: "Mojuba", url: "https://mojubarecords.bandcamp.com/track/miranda" }
  });
  function verifiedEditionSource(item) {
    const source = verifiedEditionSources[item?.id];
    return source && source.artist === item.artist && source.title === item.title && source.style === item.style ? source : null;
  }

  function weekIndex(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const part = type => parts.find(p => p.type === type).value;
    return Math.max(0, Math.floor((Date.parse(`${part("year")}-${part("month")}-${part("day")}T00:00:00Z`) - startMs) / WEEK));
  }
  function weekDate(index) { return new Date(startMs + Math.max(0, index) * WEEK).toISOString().slice(0, 10); }
  function parseEdition(value, current) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return current;
    const index = (Date.parse(`${value}T00:00:00Z`) - startMs) / WEEK;
    return Number.isInteger(index) && index >= 0 && index <= current ? index : current;
  }
  function hash(value) { let h = 2166136261; for (const c of value) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
  function ordered(rows, salt) { return [...rows].sort((a, b) => hash(salt + a.id) - hash(salt + b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)); }
  function rotated(rows, offset) { if (!rows.length) return []; const n = offset % rows.length; return [...rows.slice(n), ...rows.slice(0, n)]; }
  function choose(rows, index, count, usedArtists = new Set(), usedTracks = new Set()) {
    const result = [], candidates = rotated(ordered(rows, "sonic-weekly-v1"), index * (rows.length <= count ? 1 : count));
    for (const uniqueArtists of [true, false]) {
      for (const t of candidates) {
        const artist = t.artist.toLowerCase(), key = t.url || `${artist}|${t.title.toLowerCase()}`;
        if (result.length === count) return result;
        if (usedTracks.has(key) || (uniqueArtists && usedArtists.has(artist))) continue;
        result.push(t); usedArtists.add(artist); usedTracks.add(key);
      }
    }
    return result;
  }
  function selection(data, index, filter = "all") {
    if (filter === "psy-radar") return special;
    const date = weekDate(index);
    const tracks = data.tracks.filter(t => !t.releaseDate || t.releaseDate <= date);
    if (filter !== "all") return choose(tracks.filter(t => t.style === filter), index, 6);
    const groups = [...new Set(data.styles.map(s => s.group))];
    const usedArtists = new Set(), usedTracks = new Set(), result = [];
    for (const group of rotated(groups, index * 6)) {
      const styles = new Set(data.styles.filter(s => s.group === group).map(s => s.id));
      result.push(...choose(tracks.filter(t => styles.has(t.style) && !usedArtists.has(t.artist.toLowerCase())), index, 1, usedArtists, usedTracks));
      if (result.length >= 6) break;
    }
    return result;
  }
  function safeLink(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== "https:" || u.username || u.password) return "";
      if (u.hostname.endsWith(".bandcamp.com") && /^\/track\//.test(u.pathname)) return u.href;
      if (u.hostname === "www.deezer.com" && /^\/track\/\d+$/.test(u.pathname)) return u.href;
      if (u.hostname === "open.spotify.com" && /^\/track\/[\w]+$/.test(u.pathname)) return u.href;
      if (["youtube.com", "www.youtube.com"].includes(u.hostname) && u.pathname === "/watch" && /^[\w-]{11}$/.test(u.searchParams.get("v") || "")) return u.href;
    } catch (_) {}
    return "";
  }
  const copy = {
    pt: { title: "SonicSearch Recomenda", kicker: "DESCOBERTAS DA SEMANA", headline: "Novos sons.\nToda semana.", intro: "Seis faixas para sair do replay. Uma nova seleção do nosso catálogo a cada semana.", cadence: "TODA SEMANA", all: "Misturar estilos", style: "Escolha seu estilo", special: "Especial · Psytrance Radar #1", edition: "Edição", count: "faixas para explorar", back: "Voltar para Descobrir", prev: "Edição anterior", next: "Próxima edição", upcoming: "Próxima seleção", dateNote: "Horário de Brasília", listen: "Ouvir no", search: "Buscar no YouTube", share: "Compartilhar seleção", copied: "Seleção copiada!", manualCopy: "Selecione e copie o texto abaixo.", loading: "Preparando as descobertas…", error: "Não foi possível carregar a seleção. Tente novamente.", retry: "Tentar novamente", empty: "Ainda não há faixas disponíveis para este estilo nesta edição.", note: "Seleções automáticas do catálogo SonicSearch, com até seis faixas por estilo. Descobertas podem incluir músicas de outras épocas; a data é da seleção. Links abrem na plataforma indicada.", specialNote: "Edição especial com fontes das gravadoras. Os estilos são recortes de curadoria, e as datas de lançamento aparecem em cada faixa.", launch: "Lançamento", why: "Do catálogo SonicSearch, uma porta de entrada para", archive: "Seleção da semana", open: "Explorar a semana", teaser: "Uma nova seleção de faixas a cada semana.", read: "Seleção disponível", small: "Este estilo tem uma base menor. Algumas faixas podem voltar em outras semanas." },
    en: { title: "SonicSearch Recommends", kicker: "WEEKLY DISCOVERIES", headline: "New sounds.\nEvery week.", intro: "Six tracks to break the replay. A fresh selection from our catalog every week.", cadence: "EVERY WEEK", all: "Mix styles", style: "Choose your style", special: "Special · Psytrance Radar #1", edition: "Edition", count: "tracks to explore", back: "Back to Discover", prev: "Previous edition", next: "Next edition", upcoming: "Next selection", dateNote: "Brasília time", listen: "Listen on", search: "Search YouTube", share: "Share selection", copied: "Selection copied!", manualCopy: "Select and copy the text below.", loading: "Preparing discoveries…", error: "Could not load the selection. Please try again.", retry: "Try again", empty: "No tracks are available for this style in this edition yet.", note: "Automatic selections from the SonicSearch catalog, with up to six tracks per style. Discoveries can include older music; the date refers to the selection. Links open on the named platform.", specialNote: "A special edition with label sources. Styles reflect the editorial selection; release dates are shown on each track.", launch: "Released", why: "From the SonicSearch catalog, a doorway into", archive: "This week’s selection", open: "Explore this week", teaser: "A new selection of tracks every week.", read: "Selection available", small: "This style has a smaller catalog. Some tracks may return in other weeks." },
    es: { title: "SonicSearch Recomienda", kicker: "DESCUBRIMIENTOS SEMANALES", headline: "Nuevos sonidos.\nCada semana.", intro: "Seis temas para salir del replay. Una nueva selección del catálogo cada semana.", cadence: "CADA SEMANA", all: "Mezclar estilos", style: "Elige tu estilo", special: "Especial · Psytrance Radar #1", edition: "Edición", count: "temas para explorar", back: "Volver a Descubrir", prev: "Edición anterior", next: "Próxima edición", upcoming: "Próxima selección", dateNote: "Hora de Brasilia", listen: "Escuchar en", search: "Buscar en YouTube", share: "Compartir selección", copied: "¡Selección copiada!", manualCopy: "Selecciona y copia el texto de abajo.", loading: "Preparando descubrimientos…", error: "No se pudo cargar la selección. Inténtalo de nuevo.", retry: "Reintentar", empty: "Todavía no hay temas disponibles para este estilo en esta edición.", note: "Selecciones automáticas del catálogo SonicSearch, con hasta seis temas por estilo. Pueden incluir música de otras épocas; la fecha es de la selección. Los enlaces abren la plataforma indicada.", specialNote: "Edición especial con fuentes de los sellos. Los estilos son criterios editoriales; cada tema muestra su fecha de lanzamiento.", launch: "Lanzamiento", why: "Del catálogo SonicSearch, una puerta de entrada a", archive: "Selección de la semana", open: "Explorar la semana", teaser: "Una nueva selección de temas cada semana.", read: "Selección disponible", small: "Este estilo tiene un catálogo menor. Algunos temas pueden volver en otras semanas." }
  };
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  Object.assign(copy.pt, { sessionTitle: "Escuta da edição", sessionIntro: "Uma sequência de até três faixas desta seleção, com o contexto e as fontes originais. Você escolhe quando seguir.", sessionStart: "Ouvir {count} faixas da edição", sessionResume: "Retomar a escuta", sessionPosition: "Faixa {position} de {count}", sessionOpening: "Abrindo a faixa da edição…", sessionReady: "A faixa está no player abaixo. Use os controles para ouvir e siga quando quiser.", sessionUnavailable: "Esta faixa não está disponível no player agora. Ouça na fonte original ou siga para a próxima da edição.", sessionBusy: "O player está preparando outra faixa. Tente abrir esta faixa novamente.", sessionRetry: "Abrir esta faixa novamente", sessionPrevious: "Faixa anterior", sessionNext: "Próxima da edição", sessionFinish: "Concluir escuta", sessionBack: "Voltar à edição", sessionEnd: "Encerrar escuta", sessionSource: "Fonte original", sessionSearch: "Buscar esta faixa no YouTube" });
  Object.assign(copy.en, { sessionTitle: "Edition listening session", sessionIntro: "A sequence of up to three tracks from this selection, with context and original sources. You choose when to move on.", sessionStart: "Listen to {count} edition tracks", sessionResume: "Resume listening", sessionPosition: "Track {position} of {count}", sessionOpening: "Opening this edition’s track…", sessionReady: "The track is in the player below. Use its controls to listen and continue when you are ready.", sessionUnavailable: "This track is not available in the player right now. Use the original source or continue to the next edition track.", sessionBusy: "The player is preparing another track. Try opening this track again.", sessionRetry: "Open this track again", sessionPrevious: "Previous track", sessionNext: "Next edition track", sessionFinish: "Finish listening", sessionBack: "Back to the edition", sessionEnd: "End session", sessionSource: "Original source", sessionSearch: "Search for this track on YouTube" });
  Object.assign(copy.es, { sessionTitle: "Escucha de la edición", sessionIntro: "Una secuencia de hasta tres temas de esta selección, con contexto y fuentes originales. Tú eliges cuándo seguir.", sessionStart: "Escuchar {count} temas de la edición", sessionResume: "Retomar la escucha", sessionPosition: "Tema {position} de {count}", sessionOpening: "Abriendo el tema de la edición…", sessionReady: "El tema está en el reproductor de abajo. Usa sus controles y sigue cuando quieras.", sessionUnavailable: "Este tema no está disponible en el reproductor ahora. Usa la fuente original o sigue al próximo tema de la edición.", sessionBusy: "El reproductor está preparando otro tema. Intenta abrir este tema de nuevo.", sessionRetry: "Abrir este tema de nuevo", sessionPrevious: "Tema anterior", sessionNext: "Próximo de la edición", sessionFinish: "Terminar escucha", sessionBack: "Volver a la edición", sessionEnd: "Cerrar escucha", sessionSource: "Fuente original", sessionSearch: "Buscar este tema en YouTube" });
  Object.assign(copy.pt, { sessionTitle: "Prévias da edição", sessionIntro: "Confira quais faixas desta edição têm prévia no app. A escuta reúne até três prévias confirmadas; todas as fontes continuam abaixo.", sessionCheck: "Conferir prévias da edição", sessionChecking: "Conferindo prévias da edição…", sessionRecheck: "Conferir novamente", sessionStartOne: "Ouvir 1 prévia da edição", sessionStart: "Ouvir {count} prévias da edição", sessionNone: "Nenhuma prévia foi confirmada no app agora. Explore a seleção nas fontes abaixo ou confira novamente.", sessionSummary: "{available} de {total} faixas com prévia no app. Nesta escuta: {count}.", sessionUnconfirmed: "{count} ainda sem confirmação.", previewUnchecked: "Prévia ainda não conferida", previewChecking: "Conferindo prévia…", previewPlayable: "Prévia disponível no app", previewUnavailable: "Sem prévia no app agora", previewUnconfirmed: "Prévia não confirmada agora", sessionPosition: "Prévia {position} de {count}", sessionFailedPosition: "Esta prévia não abriu", sessionReady: "A prévia está pronta no player abaixo. Se o som não começar, use o botão de reprodução.", sessionUnavailable: "A prévia não abriu agora. A fonte original continua disponível; siga para a próxima prévia confirmada ou volte à edição.", sessionNext: "Próxima prévia", sessionRetry: "Reabrir prévia" });
  Object.assign(copy.en, { sessionTitle: "Edition previews", sessionIntro: "Check which tracks in this edition have an in-app preview. Listen to up to three confirmed previews; every source remains below.", sessionCheck: "Check edition previews", sessionChecking: "Checking edition previews…", sessionRecheck: "Check again", sessionStartOne: "Listen to 1 edition preview", sessionStart: "Listen to {count} edition previews", sessionNone: "No in-app preview was confirmed right now. Explore the edition at its sources below or check again.", sessionSummary: "{available} of {total} tracks have an in-app preview. This session: {count}.", sessionUnconfirmed: "{count} still unconfirmed.", previewUnchecked: "Preview not checked yet", previewChecking: "Checking preview…", previewPlayable: "In-app preview available", previewUnavailable: "No in-app preview right now", previewUnconfirmed: "Preview not confirmed right now", sessionPosition: "Preview {position} of {count}", sessionFailedPosition: "This preview did not open", sessionReady: "The preview is ready in the player below. If audio does not start, use the playback button.", sessionUnavailable: "The preview did not open right now. The original source remains available; continue to the next confirmed preview or return to the edition.", sessionNext: "Next preview", sessionRetry: "Open preview again" });
  Object.assign(copy.es, { sessionTitle: "Previas de la edición", sessionIntro: "Comprueba qué temas de esta edición tienen previa en la app. Escucha hasta tres previas confirmadas; todas las fuentes siguen abajo.", sessionCheck: "Comprobar previas de la edición", sessionChecking: "Comprobando previas de la edición…", sessionRecheck: "Comprobar de nuevo", sessionStartOne: "Escuchar 1 previa de la edición", sessionStart: "Escuchar {count} previas de la edición", sessionNone: "No se confirmó ninguna previa en la app ahora. Explora la edición en sus fuentes abajo o comprueba de nuevo.", sessionSummary: "{available} de {total} temas con previa en la app. En esta escucha: {count}.", sessionUnconfirmed: "{count} todavía sin confirmar.", previewUnchecked: "Previa todavía no comprobada", previewChecking: "Comprobando previa…", previewPlayable: "Previa disponible en la app", previewUnavailable: "Sin previa en la app ahora", previewUnconfirmed: "Previa no confirmada ahora", sessionPosition: "Previa {position} de {count}", sessionFailedPosition: "Esta previa no abrió", sessionReady: "La previa está lista en el reproductor de abajo. Si el audio no empieza, usa el botón de reproducción.", sessionUnavailable: "La previa no abrió ahora. La fuente original sigue disponible; continúa a la próxima previa confirmada o vuelve a la edición.", sessionNext: "Próxima previa", sessionRetry: "Abrir previa de nuevo" });
  const trackIdentity = track => `${track?.artist || ""}|${track?.title || track?.song || ""}`.toLowerCase().normalize("NFD").replace(/[^\w\s|]/g, "").trim();
  copy.pt.labelSource = "Fonte da gravadora: {label}";
  copy.en.labelSource = "Label source: {label}";
  copy.es.labelSource = "Fuente del sello: {label}";

  function mount(root, { getLanguage = () => "pt", navigate = () => {}, beforeListen = () => {}, listenToTrack = null, prepareEditionTracks = null } = {}) {
    if (!root) return null;
    let data = null, pending = null, failed = false, current = weekIndex();
    const params = new URLSearchParams(scope.location.search);
    let index = parseEdition(params.get("edition"), current), filter = params.get("weeklyStyle") || "all";
    let pinned = params.has("edition"), lastSignature = "";
    let session = null, sessionRoot = null, sessionGeneration = 0;
    let preparation = null, preparationGeneration = 0;
    const lang = () => copy[getLanguage()] ? getLanguage() : "pt";
    const c = () => copy[lang()];
    const dateLabel = date => new Intl.DateTimeFormat({ pt: "pt-BR", en: "en-GB", es: "es-ES" }[lang()], { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
    const sessionMatchesEdition = () => session && session.index === index && session.filter === filter;
    const editionKey = () => `${filter === "psy-radar" ? START : weekDate(index)}|${filter}`;
    const itemSnapshot = item => JSON.stringify([item.id, item.artist, item.title, item.style, item.url]);
    const preparationMatchesEdition = () => preparation && preparation.editionKey === editionKey();
    const availableItems = () => preparationMatchesEdition() && !preparation.busy ? preparation.items.filter(item => preparation.statuses.get(item) === "playable") : [];
    const sessionCanResume = () => sessionMatchesEdition() && preparationMatchesEdition() && preparation.statuses.get(session.items[session.position]) === "playable";
    function invalidatePreparation() {
      preparationGeneration++;
      preparation = null;
    }
    async function checkEditionPreviews() {
      if (!data || typeof prepareEditionTracks !== "function" || preparation?.busy) return;
      const items = selection(data, index, filter);
      if (!items.length) return;
      const generation = ++preparationGeneration;
      const active = { editionKey: editionKey(), items, snapshots: items.map(itemSnapshot), statuses: new Map(), busy: true, checked: false };
      preparation = active;
      render();
      const isCurrent = () => preparation === active && active.busy && generation === preparationGeneration && active.editionKey === editionKey() && active.items.every((item, i) => itemSnapshot(item) === active.snapshots[i]);
      let timer;
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => prepareEditionTracks(items, { editionKey: active.editionKey, isCurrent })),
          new Promise(resolve => { timer = scope.setTimeout(() => resolve(null), 30000); })
        ]);
        if (!isCurrent()) return;
        const rows = result?.ok === true && Array.isArray(result.results) ? result.results : [];
        for (const item of items) {
          const matching = rows.filter(row => row?.item === item);
          const status = matching.length === 1 && ["playable", "unavailable", "unconfirmed"].includes(matching[0].status) ? matching[0].status : "unconfirmed";
          active.statuses.set(item, status);
        }
      } catch (_) {
        if (!isCurrent()) return;
        items.forEach(item => active.statuses.set(item, "unconfirmed"));
      } finally {
        scope.clearTimeout(timer);
        if (preparation === active && generation === preparationGeneration && active.editionKey === editionKey()) {
          active.busy = false;
          active.checked = true;
          render();
          root.querySelector("#weeklySessionStart:not(:disabled), #weeklySessionRecheck")?.focus({ preventScroll: true });
        }
      }
    }
    function renderSession() {
      if (!sessionRoot) {
        const playerPanel = document.getElementById("swipeStartPanel");
        if (!playerPanel) return;
        sessionRoot = document.createElement("aside");
        sessionRoot.id = "weeklyListeningSession";
        sessionRoot.className = "weekly-listening-session";
        sessionRoot.setAttribute("aria-labelledby", "weeklyListeningTitle");
        playerPanel.prepend(sessionRoot);
        sessionRoot.addEventListener("click", event => {
          const id = event.target.closest("button")?.id;
          if (id === "weeklyListeningBack") { render(); navigate("recommends"); }
          if (id === "weeklyListeningEnd") endSession();
          if (id === "weeklyListeningPrevious" && session && !session.busy && session.position > 0) void openSessionTrack(session.position - 1);
          if (id === "weeklyListeningNext" && session && !session.busy) {
            if (session.position + 1 < session.items.length) void openSessionTrack(session.position + 1);
            else endSession();
          }
          if (id === "weeklyListeningRetry" && session && !session.busy) void openSessionTrack(session.position);
          if (event.target.closest("a")) beforeListen();
        });
      }
      sessionRoot.hidden = !session;
      if (!session) { sessionRoot.innerHTML = ""; return; }
      const t = c(), track = session.items[session.position];
      const direct = safeLink(track.url);
      const labelSource = verifiedEditionSource(track);
      const source = direct || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.artist} ${track.title}`)}`;
      const style = data?.styles.find(s => s.id === track.style)?.label || track.style;
      const reason = track.note?.[lang()] || `${t.why} ${style}.`;
      const state = session.busy ? t.sessionOpening : session.result === "opened" ? t.sessionReady : session.result === "busy" ? t.sessionBusy : t.sessionUnavailable;
      sessionRoot.setAttribute("aria-busy", String(session.busy));
      sessionRoot.innerHTML = `<div class="weekly-listening-head"><div><p class="weekly-kicker">${t.title} · ${dateLabel(session.date)}</p><h4 id="weeklyListeningTitle">${t.sessionTitle}</h4></div><button id="weeklyListeningEnd" class="weekly-share" type="button">${t.sessionEnd}</button></div>
        <p class="weekly-listening-position">${session.result === "unavailable" ? t.sessionFailedPosition : t.sessionPosition.replace("{position}", session.position + 1).replace("{count}", session.items.length)}</p>
        <p class="weekly-listening-track">${escape(track.artist)} — ${escape(track.title)}</p><p class="weekly-reason">${escape(reason)}</p>
        <p id="weeklyListeningStatus" class="weekly-status" role="status" aria-live="polite" aria-atomic="true">${state}</p>
        <div class="weekly-listening-actions"><button id="weeklyListeningPrevious" class="weekly-share" type="button" ${session.busy || session.position === 0 ? "disabled" : ""}>${t.sessionPrevious}</button><button id="weeklyListeningNext" class="weekly-session-start" type="button" ${session.busy ? "disabled" : ""}>${session.position + 1 < session.items.length ? t.sessionNext : t.sessionFinish}</button>${!session.busy && session.result !== "opened" ? `<button id="weeklyListeningRetry" class="weekly-share" type="button">${t.sessionRetry}</button>` : ""}</div>
        <div class="weekly-listening-links"><button id="weeklyListeningBack" class="weekly-back" type="button">${t.sessionBack}</button><a href="${escape(source)}" target="_blank" rel="noopener noreferrer">${direct ? t.sessionSource : t.sessionSearch} ↗</a>${labelSource ? `<a class="weekly-label-source" href="${escape(labelSource.url)}" target="_blank" rel="noopener noreferrer">${escape(t.labelSource.replace("{label}", labelSource.label))} ↗</a>` : ""}</div>`;
    }
    function endSession() {
      sessionGeneration++;
      session = null;
      beforeListen();
      renderSession();
      navigate("recommends");
      render();
      root.querySelector("#weeklySessionStart, #weeklySessionRecheck")?.focus();
    }
    async function openSessionTrack(position) {
      if (!session || typeof listenToTrack !== "function") return;
      const active = session, generation = ++sessionGeneration;
      active.position = position; active.busy = true; active.result = "";
      beforeListen();
      renderSession();
      navigate("discover");
      sessionRoot?.scrollIntoView({ block: "start", behavior: "auto" });
      const isCurrent = () => session === active && generation === sessionGeneration;
      try {
        const result = await listenToTrack(active.items[position], { edition: active.date, position: position + 1, isCurrent });
        if (isCurrent()) active.result = result?.ok === true ? "opened" : result?.reason === "busy" ? "busy" : "unavailable";
      } catch (_) { if (isCurrent()) active.result = "unavailable"; }
      finally {
        if (isCurrent()) {
          if (["unavailable", "opened"].includes(active.result) && preparation?.items.includes(active.items[position])) {
            preparation.statuses.set(active.items[position], active.result === "opened" ? "playable" : "unavailable");
          }
          active.busy = false; renderSession();
          sessionRoot?.querySelector("#weeklyListeningNext")?.focus({ preventScroll: true });
        }
      }
    }
    function startSession() {
      if (!data || typeof listenToTrack !== "function") return;
      if (!sessionCanResume()) {
        const items = availableItems().slice(0, 3);
        if (!items.length) return;
        session = { index, filter, date: filter === "psy-radar" ? START : weekDate(index), items, position: 0, busy: false, result: "" };
      }
      if (!session.busy) void openSessionTrack(session.position);
      else navigate("discover");
    }
    function refreshEntry() {
      const values = { weeklyTeaserKicker: c().cadence, weeklyTeaserTitle: c().title, weeklyTeaserText: c().teaser, weeklyTeaserOpen: c().open, moreRecommendsKicker: c().kicker, moreRecommendsTitle: c().title, moreRecommendsDescription: c().teaser };
      for (const [id, value] of Object.entries(values)) { const el = document.getElementById(id); if (el) el.textContent = value; }
    }
    function render() {
      const focused = root.contains(document.activeElement) ? document.activeElement.id : "";
      const t = c(), isSpecial = filter === "psy-radar", date = isSpecial ? START : weekDate(index);
      const items = data ? selection(data, index, filter) : [];
      const availability = preparationMatchesEdition() ? preparation : null;
      const playable = availableItems();
      const queueCount = Math.min(3, playable.length);
      const unconfirmed = availability?.checked ? items.filter(item => availability.statuses.get(item) !== "playable" && availability.statuses.get(item) !== "unavailable").length : 0;
      const summary = availability?.busy ? t.sessionChecking : availability?.checked ?
        `${playable.length ? t.sessionSummary.replace("{available}", playable.length).replace("{total}", items.length).replace("{count}", queueCount) : t.sessionNone}${unconfirmed ? ` ${t.sessionUnconfirmed.replace("{count}", unconfirmed)}` : ""}` : t.sessionIntro;
      const startLabel = sessionCanResume() ? t.sessionResume : availability?.busy ? t.sessionChecking : availability?.checked ? (queueCount === 1 ? t.sessionStartOne : t.sessionStart.replace("{count}", queueCount)) : t.sessionCheck;
      const groups = data ? [...new Set(data.styles.map(s => s.group))] : [];
      const options = `<option value="all">${t.all}</option><option value="psy-radar">${t.special}</option>` + groups.map(group => `<optgroup label="${escape(group)}">${data.styles.filter(s => s.group === group).map(s => `<option value="${escape(s.id)}">${escape(s.label)}</option>`).join("")}</optgroup>`).join("");
      root.innerHTML = `
        <button id="weeklyBack" type="button" class="weekly-back">← ${t.back}</button>
        <header class="weekly-hero">
          <div class="weekly-hero-copy"><p class="weekly-kicker">${t.kicker}</p><h3 id="weeklyRecommendsTitle">${t.title}</h3><p class="weekly-headline">${t.headline.replace("\n", "<br>")}</p><p class="weekly-intro">${t.intro}</p></div>
          <div class="weekly-record" aria-hidden="true"><span>SS<span>SELECTS</span></span><i></i></div>
          <div class="weekly-cadence"><span class="weekly-live-dot"></span>${t.cadence}<span> / </span>${t.dateNote}</div>
        </header>
        <div class="weekly-toolbar"><div><label for="weeklyStyleSelect">${t.style}</label><select id="weeklyStyleSelect">${options}</select></div><button id="weeklyShare" class="weekly-share" type="button" ${!items.length ? "disabled" : ""}>${t.share} ↗</button></div>
        <div class="weekly-edition"><div><p>${isSpecial ? "PSYTRANCE RADAR #1" : `${t.edition} ${String(index + 1).padStart(3, "0")}`}</p><h4>${dateLabel(date)}</h4></div><span>${data ? items.length : "—"} ${t.count}</span><div class="weekly-edition-nav"><button id="weeklyPrev" type="button" aria-label="${t.prev}" ${index === 0 || isSpecial ? "disabled" : ""}>←</button><button id="weeklyNext" type="button" aria-label="${t.next}" ${index >= current || isSpecial ? "disabled" : ""}>→</button></div></div>
        ${items.length ? `<section class="weekly-session-entry" aria-labelledby="weeklySessionEntryTitle" aria-busy="${Boolean(availability?.busy)}"><div><h5 id="weeklySessionEntryTitle">${t.sessionTitle}</h5><p id="weeklyPreviewSummary" role="status" aria-live="polite" aria-atomic="true">${summary}</p></div><div class="weekly-session-buttons">${!availability?.checked || queueCount ? `<button id="weeklySessionStart" class="weekly-session-start" type="button" aria-describedby="weeklyPreviewSummary" ${availability?.busy || typeof listenToTrack !== "function" || typeof prepareEditionTracks !== "function" ? "disabled" : ""}>${startLabel}</button>` : ""}${availability?.checked ? `<button id="weeklySessionRecheck" class="weekly-share" type="button">${t.sessionRecheck}</button>` : ""}</div></section>` : ""}
        <p id="weeklyStatus" class="weekly-status" role="status">${!data ? failed ? t.error : t.loading : items.length === 0 ? t.empty : (items.length < 6 || (filter !== "all" && !isSpecial && data.tracks.filter(track => track.style === filter).length <= 6)) ? t.small : ""}</p>
        ${failed ? `<button id="weeklyRetry" class="weekly-share" type="button">${t.retry}</button>` : ""}
        <ol class="weekly-track-list">${items.map((track, i) => {
          const style = data.styles.find(s => s.id === track.style)?.label || track.style;
          const direct = safeLink(track.url);
          const url = direct || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.artist} ${track.title}`)}`;
          const provider = direct.includes("bandcamp.com") ? "Bandcamp" : direct.includes("deezer.com") ? "Deezer" : direct.includes("spotify.com") ? "Spotify" : "YouTube";
          const listen = direct ? `${t.listen} ${provider}` : t.search;
          const reason = track.note?.[lang()] || `${t.why} ${style}.`;
          const labelSource = verifiedEditionSource(track);
          const previewStatus = availability?.busy ? "checking" : availability?.checked ? availability.statuses.get(track) || "unconfirmed" : "unchecked";
          const previewLabel = t[{ checking: "previewChecking", playable: "previewPlayable", unavailable: "previewUnavailable", unconfirmed: "previewUnconfirmed", unchecked: "previewUnchecked" }[previewStatus]];
          return `<li class="weekly-track" data-weekly-track="${escape(track.id)}" style="--weekly-track-hue:${[160, 204, 38, 294, 8, 74][i]}"><span class="weekly-track-number" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span><div class="weekly-track-copy"><div class="weekly-track-meta"><span>${escape(track.tag || style)}</span>${track.releaseDate ? `<small>${t.launch} · ${dateLabel(track.releaseDate)}</small>` : ""}</div><p class="weekly-artist">${escape(track.artist)}</p><h5>${escape(track.title)}</h5><p class="weekly-reason">${escape(reason)}</p><p class="weekly-preview-status" data-weekly-preview="${previewStatus}">${previewLabel}</p></div><div class="weekly-source-links"><a class="weekly-listen" href="${escape(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escape(`${listen}: ${track.artist} — ${track.title}`)}">${listen}<span aria-hidden="true">↗</span></a>${labelSource ? `<a class="weekly-label-source" href="${escape(labelSource.url)}" target="_blank" rel="noopener noreferrer">${escape(t.labelSource.replace("{label}", labelSource.label))} ↗</a>` : ""}</div></li>`;
        }).join("")}</ol>
        <div id="weeklyCopyFallback" hidden><label for="weeklyCopyText">${t.manualCopy}</label><textarea id="weeklyCopyText" readonly rows="8"></textarea></div>
        <footer class="weekly-footer"><p>${isSpecial ? t.specialNote : t.note}</p><div><span>${t.upcoming}</span><strong>${dateLabel(weekDate(current + 1))}</strong></div></footer>`;
      root.querySelector("#weeklyStyleSelect").value = filter;
      root.setAttribute("aria-busy", String(!data && !failed));
      renderSession();
      if (focused) root.querySelector(`#${focused}`)?.focus({ preventScroll: true });
    }
    async function load() {
      if (data) return;
      if (pending) return pending;
      failed = false; render();
      pending = (async () => {
        try {
          const controller = new AbortController();
          const timeout = scope.setTimeout(() => controller.abort(), 15000);
          let response;
          try { response = await fetch("data/weekly-catalog-v1.json?v=20260916weekly1", { cache: "force-cache", signal: controller.signal }); }
          finally { scope.clearTimeout(timeout); }
          if (!response.ok) throw new Error("weekly_catalog_unavailable");
          const result = await response.json();
          if (result.version !== 1 || !Array.isArray(result.styles) || !Array.isArray(result.tracks)) throw new Error("weekly_catalog_invalid");
          data = result;
          if (!["all", "psy-radar", ...data.styles.map(s => s.id)].includes(filter)) filter = "all";
        } catch (_) { failed = true; }
        finally { pending = null; render(); }
      })();
      return pending;
    }
    async function share() {
      if (!data) return;
      const t = c(), date = filter === "psy-radar" ? START : weekDate(index);
      const url = new URL("https://sonicsearch.app/");
      url.searchParams.set("tab", "recommends"); url.searchParams.set("edition", date); url.searchParams.set("weeklyStyle", filter);
      const content = `${t.title} · ${dateLabel(date)}\n\n` + selection(data, index, filter).map((track, i) => `${i + 1}. ${track.artist} — ${track.title}\n${safeLink(track.url) || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${track.artist} ${track.title}`)}`}`).join("\n\n");
      try {
        if (navigator.share) { await navigator.share({ title: t.title, text: content, url: url.href }); return; }
        await navigator.clipboard.writeText(`${content}\n\n${url.href}`);
        root.querySelector("#weeklyStatus").textContent = t.copied;
      } catch (error) {
        if (error.name === "AbortError") return;
        root.querySelector("#weeklyCopyFallback").hidden = false;
        const field = root.querySelector("#weeklyCopyText"); field.value = `${content}\n\n${url.href}`; field.focus(); field.select();
      }
    }
    function refresh() {
      const next = weekIndex();
      if (next !== current) { current = next; if (!pinned) { index = next; invalidatePreparation(); } }
      refreshEntry();
      const signature = [lang(), current, index, filter, sessionGeneration].join("|");
      if (signature !== lastSignature) { lastSignature = signature; render(); }
    }
    root.addEventListener("click", event => {
      const link = event.target.closest(".weekly-listen, .weekly-label-source"); if (link) beforeListen();
      const id = event.target.closest("button")?.id;
      if (id === "weeklyBack") navigate("discover");
      if (id === "weeklyRetry") void load();
      if (id === "weeklyShare") void share();
      if (id === "weeklySessionStart") {
        if (sessionCanResume() || preparationMatchesEdition() && preparation.checked) startSession();
        else void checkEditionPreviews();
      }
      if (id === "weeklySessionRecheck") { invalidatePreparation(); void checkEditionPreviews(); }
      if (id === "weeklyPrev" && index > 0) { index--; pinned = true; invalidatePreparation(); render(); }
      if (id === "weeklyNext" && index < current) { index++; pinned = index !== current; invalidatePreparation(); render(); }
    });
    root.addEventListener("change", event => { if (event.target.id === "weeklyStyleSelect") { filter = event.target.value; invalidatePreparation(); render(); } });
    document.getElementById("weeklyTeaserButton")?.addEventListener("click", () => navigate("recommends"));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    scope.addEventListener("focus", refresh);
    scope.addEventListener("sonic:profile-changed", () => {
      invalidatePreparation(); sessionGeneration++; session = null; render();
    });
    // Also updates a page left open across midnight on Wednesday.
    scope.setInterval(() => { if (!document.hidden && weekIndex() !== current) refresh(); }, 60000);
    refresh();
    return { open() { refresh(); return load(); }, refresh,
      requiresExactRecording(track) {
        return Boolean(session && trackIdentity(track) === trackIdentity(session.items[session.position]));
      },
      playbackUnavailable(track) {
        if (session && trackIdentity(track) === trackIdentity(session.items[session.position])) {
          if (preparation?.items.includes(session.items[session.position])) preparation.statuses.set(session.items[session.position], "unavailable");
          session.result = "unavailable"; session.busy = false; renderSession();
        }
      },
      trackChanged(track) {
        if (session && trackIdentity(track) !== trackIdentity(session.items[session.position])) {
          sessionGeneration++; session = null; renderSession();
        }
      }
    };
  }
  const api = Object.freeze({ START, weekIndex, weekDate, parseEdition, selection, safeLink, special, mount });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else scope.SonicWeeklyRecommends = api;
})(typeof window !== "undefined" ? window : globalThis);

;
/* web-style-art */
// The two editions are independent local files. Only known catalog IDs form URLs.
(function (root) {
  "use strict";
  const groups = Object.freeze({
    rock_wave: Object.freeze("rock alternative_rock indie_rock classic_rock hard_rock psychedelic_rock grunge shoegaze punk post_punk new_wave darkwave".split(" ")),
    psytrance: Object.freeze("psytrance forest_psy dark_psy twilight_psy dark_experimental psycore psybreaks psybient freeform full_on full_on_night full_on_morning psy_comercial progressive_psy slambient hi_tech dark_progressive goa_trance trance_uplifting tech_trance hard_trance progressive_trance acid_trance balearic_trance dream_trance vocal_trance".split(" ")),
    techno: Object.freeze("techno acid_techno hard_techno dub_techno hypnotic_techno raw_techno detroit_techno deep_techno ambient_techno bleep_techno tribal_techno hardgroove_techno broken_techno schranz ebm minimal_techno melodic_techno industrial_techno peak_time_techno gabber".split(" ")),
    edm: Object.freeze("edm progressive_edm big_room_house future_house slap_house tropical_house complextro electronic_dance_pop eurodance edm_trap melodic_dubstep brostep big_room_techno mainstage_techno".split(" ")),
    house: Object.freeze("house deep_house tech_house progressive_house afro_house organic_house bass_house electro_house minimal_deep_tech jackin_house soulful_house disco_house garage_house chicago_house french_house funky_house tribal_house latin_house piano_house melodic_house microhouse ghetto_house".split(" ")),
    drum_and_bass: Object.freeze("drum_and_bass liquid_dnb neurofunk jump_up jungle darkstep techstep hardstep atmospheric_jungle ragga_jungle sambass drumfunk big_beat breakbeat brazilian_funk uk_garage future_garage dubstep chillstep post_dubstep drumstep halftime_bass footwork_juke trap future_bass riddim experimental_bass wave hardwave breakcore nu_skool_breaks florida_breaks bassline uk_bass wonky glitch_hop neurohop jersey_club baltimore_club ballroom_vogue_beats kuduro_eletronico batida singeli shangaan_electro ghettotech".split(" ")),
    hardstyle: Object.freeze("hardstyle hardcore frenchcore speedcore rawstyle crossbreed euphoric_hardstyle reverse_bass hard_dance uk_hardcore terrorcore extratone makina".split(" ")),
    downtempo: Object.freeze("downtempo ambient chillout trip_hop coldwave synthwave witch_house idm electro dark_ambient space_ambient ambient_house ambient_dub lowercase microsound electroacoustic musique_concrete berlin_school kosmische_musik italo_disco hi_nrg retrowave outrun darksynth minimal_wave futurepop industrial_dance deconstructed_club".split(" ")),
    hip_hop_rap: Object.freeze("hip_hop rap_brasileiro trap_brasileiro trap_rap west_coast_hip_hop lofi_beats alternative_hip_hop".split(" ")),
    reggae_dub: Object.freeze("reggae roots_reggae dub dancehall ska".split(" ")),
    pop_soul: Object.freeze("pop rnb soul funk_soul kpop indie_pop neo_soul".split(" ")),
    jazz_blues: Object.freeze("jazz blues bebop electric_blues soul_jazz jazz_vocal".split(" ")),
    brazilian: Object.freeze("indie_brasileiro rock_brasileiro mpb samba bossa_nova forro sertanejo pagode".split(" ")),
    latin_caribbean: Object.freeze("reggaeton bachata cumbia salsa".split(" ")),
    folk_country_traditional: Object.freeze("indie_folk folk country folk_rock".split(" ")),
    african_global: Object.freeze("amapiano afrobeats".split(" ")),
    metal: Object.freeze("metal black_metal death_metal thrash_metal pop_punk".split(" ")),
    classical: Object.freeze("classical".split(" "))
  });
  const known = new Set(Object.values(groups).flat());
  const imageURL = (edition, id) => "web-style-art/v1/" + edition + "/" + id + ".webp";

  // Generated with node scripts/build-web-style-thumbnails.mjs. Keep a
  // separate ID map so reordering families cannot shift any artwork.
  const thumbnails = {"url":"web-style-art/v1/ink-thumbnails-0a1051d384f2.webp","columns":18,"stride":48,"gutter":2,"scale":2,"ids":"acid_techno acid_trance afro_house afrobeats alternative_hip_hop alternative_rock amapiano ambient ambient_dub ambient_house ambient_techno atmospheric_jungle bachata balearic_trance ballroom_vogue_beats baltimore_club bass_house bassline batida bebop berlin_school big_beat big_room_house big_room_techno black_metal bleep_techno blues bossa_nova brazilian_funk breakbeat breakcore broken_techno brostep chicago_house chillout chillstep classic_rock classical coldwave complextro country crossbreed cumbia dancehall dark_ambient dark_experimental dark_progressive dark_psy darkstep darksynth darkwave death_metal deconstructed_club deep_house deep_techno detroit_techno disco_house downtempo dream_trance drum_and_bass drumfunk drumstep dub dub_techno dubstep ebm edm edm_trap electric_blues electro electro_house electroacoustic electronic_dance_pop euphoric_hardstyle eurodance experimental_bass extratone florida_breaks folk folk_rock footwork_juke forest_psy forro freeform french_house frenchcore full_on full_on_morning full_on_night funk_soul funky_house future_bass future_garage future_house futurepop gabber garage_house ghetto_house ghettotech glitch_hop goa_trance grunge halftime_bass hard_dance hard_rock hard_techno hard_trance hardcore hardgroove_techno hardstep hardstyle hardwave hi_nrg hi_tech hip_hop house hypnotic_techno idm indie_brasileiro indie_folk indie_pop indie_rock industrial_dance industrial_techno italo_disco jackin_house jazz jazz_vocal jersey_club jump_up jungle kosmische_musik kpop kuduro_eletronico latin_house liquid_dnb lofi_beats lowercase mainstage_techno makina melodic_dubstep melodic_house melodic_techno metal microhouse microsound minimal_deep_tech minimal_techno minimal_wave mpb musique_concrete neo_soul neurofunk neurohop new_wave nu_skool_breaks organic_house outrun pagode peak_time_techno piano_house pop pop_punk post_dubstep post_punk progressive_edm progressive_house progressive_psy progressive_trance psy_comercial psybient psybreaks psychedelic_rock psycore psytrance punk ragga_jungle rap_brasileiro raw_techno rawstyle reggae reggaeton retrowave reverse_bass riddim rnb rock rock_brasileiro roots_reggae salsa samba sambass schranz sertanejo shangaan_electro shoegaze singeli ska slambient slap_house soul soul_jazz soulful_house space_ambient speedcore synthwave tech_house tech_trance techno techstep terrorcore thrash_metal trance_uplifting trap trap_brasileiro trap_rap tribal_house tribal_techno trip_hop tropical_house twilight_psy uk_bass uk_garage uk_hardcore vocal_trance wave west_coast_hip_hop witch_house wonky"};
  const slots = new Map(thumbnails.ids.split(" ").map((id, index) => [id, index]));
  let atlasFailed = false;
  const initiallyExpanded = root.matchMedia?.("(min-width: 761px)")?.matches;

  // Change the scene on each family's cover daily without changing the filter.
  function featured(id, today) {
    const styles = Object.prototype.hasOwnProperty.call(groups, id) && groups[id];
    if (!styles) return "";
    const day = Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000);
    return styles[day % styles.length];
  }

  function attach(host, id, isGroup = false) {
    if (!host) return;
    const today = isGroup || host.id === "dailySubgenre" ? new Date() : null;
    const style = isGroup ? featured(id, today) : id;
    const previous = host.firstElementChild;
    const current = previous?.classList.contains("sonic-style-photo") ? previous : null;
    if (!known.has(style)) {
      current?.remove();
      return;
    }

    // Illustrated sleeves in the style list. Photography in the search results
    // and on featured tiles. Keep the day's pick distinct from the adjacent tiles.
    const illustrated = host.id === "topSwipeFallback" || !!host.dataset.style ||
      (host.id === "dailySubgenre" && Object.keys(groups).some(key => featured(key, today) === style));
    const src = imageURL(illustrated ? "ink" : "photo", style);
    if (current?.dataset.art === src) return current;
    const img = host.ownerDocument.createElement("img");
    img.className = "sonic-style-photo";
    img.dataset.art = src;
    img.alt = "";
    img.draggable = false;
    img.loading = host.dataset.quickGenre || host.id === "dailySubgenre" ? "eager" : "lazy";
    img.decoding = "async";
    img.fetchPriority = host.id === "dailySubgenre" ? "auto" : "low";
    const slot = host.dataset.webPickerStyle === style && !atlasFailed && "srcset" in img
      ? slots.get(style) : undefined;
    img.addEventListener("error", () => {
      // Do not replace an official cover or re-insert a detached image.
      if (!img.parentNode) return;
      if (img.hasAttribute("srcset")) {
        atlasFailed = true;
        img.loading = "lazy";
        img.removeAttribute("srcset");
        img.style.removeProperty("object-position");
        img.src = src;
      } else if (img.getAttribute("src") === src) {
        img.src = imageURL(illustrated ? "photo" : "ink", style);
      } else {
        img.hidden = true;
      }
    });
    current?.remove();
    host.prepend(img);
    if (slot === undefined) {
      img.src = src;
    } else {
      // A single density candidate gives the same CSS crop at every DPR.
      // No src here: a 1x candidate would load full-size art on desktops.
      if (initiallyExpanded) img.loading = "eager";
      const { columns, stride, gutter, url, scale } = thumbnails;
      const x = slot % columns * stride + gutter;
      const y = Math.floor(slot / columns) * stride + gutter;
      img.style.objectPosition = `-${x}px -${y}px`;
      img.srcset = `${url} ${scale}x`;
    }
    return img;
  }

  root.SonicStyleArt = Object.freeze({ groups, attach });
})(window);
