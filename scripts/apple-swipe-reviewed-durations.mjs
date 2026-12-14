// The original editorial rows identify the artist, full title and label but
// omit duration. These reviewed Apple track lists supplied the duration in
// milliseconds, independently cross-checked against the track lookup. The
// map pins the full binding, including both metadata and playback receipts.
// Apple album + track list response hashes: 1d560a271ade62d5d99bd599795094c919febbdd5fefaff85af67c74b7a9a6f8 / 1d560a271ade62d5d99bd599795094c919febbdd5fefaff85af67c74b7a9a6f8
// Apple album + track list response hashes: 2f2334c46202eb056e9c3173c3299147b6bce372c95d40a46098b1ac8a4f2086 / 2f2334c46202eb056e9c3173c3299147b6bce372c95d40a46098b1ac8a4f2086
// Apple album + track list response hashes: 57e3a93748a8e173cd4854b569ea1f1c6be2d7a1f03b6af709660eba08313538 / 57e3a93748a8e173cd4854b569ea1f1c6be2d7a1f03b6af709660eba08313538
// Apple album + track list response hashes: 583c517d5531ffbdac45161cec7064149a54354044a55f782e22d7b27f3a520f / 583c517d5531ffbdac45161cec7064149a54354044a55f782e22d7b27f3a520f
// Apple album + track list response hashes: bd74a269b89f90bca18f87fd400e6b0191026c39caea999ab4322a4e2c5a8d75 / bd74a269b89f90bca18f87fd400e6b0191026c39caea999ab4322a4e2c5a8d75
// Apple album + track list response hashes: cc2911e94268f22f0bc490dc921927333a438040380028d4402a1ba127029a6d / cc2911e94268f22f0bc490dc921927333a438040380028d4402a1ba127029a6d
// Apple album + track list response hashes: d767970292a9d9efe5da266d4de89537df1c4812ba5979efc11b87aa128f64b2 / 64ee226c4e90144b8cdd42f3090be1ea17279c135ae2d3c7f966f46629903196
// Apple album + track list response hashes: dffe4cab0c68480de7600b5f86a263b7d43be16ad22260b605fc0399bc7dfb2c / dffe4cab0c68480de7600b5f86a263b7d43be16ad22260b605fc0399bc7dfb2c
const editions = new Map([
  ["6a464de93c42f79a7868a0ed3586965d908da9cc69d35a959f75efc2f8ca4901", {
    source: "techno_enrichment_v5_20260621.csv", style: "ambient_techno", artist: "Kenny Larkin", song: "Tedra", label: "Warp Records", bpm: "125", day: "",
    id: "288651592", artistId: "42004411", albumId: "288651574", album: "Azimuth", copyright: "℗ 1994 Warp Records Limited Under Exclusive Licence From Art Of Dance", position: 7, count: 11, ms: 341107
  }],
  ["22b32db219317bd183ced1189a2c8902597875643e3d1fe7fe32ab9c77e1d672", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Peverelist & Kowton", song: "Raw Code", label: "Livity Sound", bpm: "130", day: "",
    id: "1282904420", artistId: "261266704", albumId: "1282904413", album: "Livity Sound", copyright: "℗ 2013 Livity Sound Recordings", position: 2, count: 18, ms: 356669
  }],
  ["8a287c975e2a37b27a0cc967166b2d87cb3d06e63135381dc1d6ddb80a5b5c5c", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "Maddix", song: "Zero", label: "Revealed Recordings", bpm: "", day: "2019-02-01",
    id: "1451287298", artistId: "268115002", albumId: "1451287296", album: "Zero - Single", copyright: "℗ 2019 Revealed Music B.V.", position: 2, count: 2, ms: 160312
  }],
  ["c4dfdd7d90256c0edb837a2ba35c8f67dd51a46f5ff209f4bbf7731f2a37304e", {
    source: "techno_enrichment_v3_20260621.csv", style: "broken_techno", artist: "Skee Mask", song: "Rev8617", label: "Ilian Tape", bpm: "132", day: "",
    id: "1386727321", artistId: "930597571", albumId: "1386727307", album: "Compro", copyright: "℗ 2018 Ilian Tape", position: 3, count: 12, ms: 224349
  }],
  ["0b8d194e820100f975ea96afc9dcffecc57cd11eb80585f594bd4fc4c7993a58", {
    source: "techno_enrichment_v3_20260621.csv", style: "hypnotic_techno", artist: "Rrose", song: "Waterfall", label: "Eaux", bpm: "128", day: "",
    id: "1319334796", artistId: "319709062", albumId: "1319334670", album: "Merchant of Salt - Single", copyright: "℗ 2011 Eaux", position: 1, count: 2, ms: 434090
  }],
  ["cdb9ad3345448336ff662b3f305e1b9612413f5ad916afd221460d5a121e21b5", {
    source: "techno_enrichment_v3_20260621.csv", style: "hardgroove_techno", artist: "DJ Shufflemaster", song: "EXP", label: "Tresor", bpm: "136", day: "",
    id: "1654715853", artistId: "6470065", albumId: "1654715850", album: "Exp", copyright: "℗ 2022 Tresor Records", position: 1, count: 17, ms: 326421
  }],
  ["65708297b4b03375279ca380cac7431ae8562144c77e70441aa953299944c5a1", {
    source: "techno_enrichment_v3_20260621.csv", style: "broken_techno", artist: "Bruce", song: "Steals", label: "Hessle Audio", bpm: "128", day: "",
    id: "1089014515", artistId: "524945136", albumId: "1089014514", album: "Steals - EP", copyright: "℗ 2016 Hessle Audio", position: 1, count: 3, ms: 384443
  }],
  ["b01cfd0d6d1e5c727f8b7ba911440f5a012078bb3b637688a9a5c96542fe711d", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Asusu", song: "Velez", label: "Livity Sound", bpm: "130", day: "",
    id: "1282881621", artistId: "64973781", albumId: "1282881616", album: "Velez / Rendering - Single", copyright: "℗ 2013 Livity Sound Recordings", position: 1, count: 2, ms: 352954
  }],
  ["898aff37e8d09394c36bba40791a278f39729d674c365fec0c2558d218d97f88", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "2562", song: "Flashback", label: "Tectonic", bpm: "128", day: "",
    id: "1284200421", artistId: "275077060", albumId: "1284198619", album: "Unbalance", copyright: "℗ 2009 Tectonic", position: 2, count: 13, ms: 280453
  }],
  ["34b25690cc07ad01d7efd831273289e8098b0fec58693f18c381dcaf9ad85f9c", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Zenker Brothers", song: "Berg 10", label: "Ilian Tape", bpm: "132", day: "",
    id: "915785999", artistId: "511854358", albumId: "915785996", album: "Berg 10 - Single", copyright: "℗ 2010 Ilian Tape", position: 1, count: 3, ms: 446880
  }],
  ["6e7cdff7a2b30e792224bbe6af5a89d727fb75175e848de64ff3f9dac7126f98", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Call Super", song: "Sulu Sekou", label: "Houndstooth", bpm: "128", day: "",
    id: "1782550312", artistId: "449183673", albumId: "1782550220", album: "Suzi Ecto", copyright: "℗ 2014 Houndstooth", position: 3, count: 11, ms: 264572
  }],
  ["17fd1ba405ee86b773e3600bcc24847db6df84f59c3331a666a76c269eb8b4f9", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Shackleton", song: "Blood On My Hands", label: "Skull Disco", bpm: "128", day: "",
    id: "904675146", artistId: "265839933", albumId: "904675116", album: "Soundboy’s Nuts Get Ground up Proper - Single", copyright: "℗ 2006 Skull Disco", position: 1, count: 3, ms: 450413
  }],
  ["76d7ed0d4529fc8dad473b4994195a711d50ece9b3ce52830763d814bbe4bf10", {
    source: "techno_enrichment_v5_20260621.csv", style: "broken_techno", artist: "Errorsmith", song: "Superlative Fatigue", label: "PAN", bpm: "130", day: "",
    id: "1501576510", artistId: "4294402", albumId: "1501576006", album: "Superlative Fatigue", copyright: "℗ 2017 PAN", position: 5, count: 8, ms: 296558
  }],
  ["1bd37f1d58725e184b1c9a28635e9c57caf3403a28d5c841a01182854e5999bb", {
    source: "techno_enrichment_v3_20260621.csv", style: "deep_techno", artist: "Artefakt", song: "The Fifth Planet", label: "Delsin", bpm: "128", day: "",
    id: "1034310835", artistId: "288163743", albumId: "1034310816", album: "The Fifth Planet - EP", copyright: "℗ 2015 Delsin Records", position: 3, count: 3, ms: 693645
  }],
  ["8ef54e34285b18bbe9ae9917aeaabcb4a02a5eb7dd2cba6573a4a2f86913d1df", {
    source: "techno_enrichment_v3_20260621.csv", style: "deep_techno", artist: "Polar Inertia", song: "The Last Vehicle", label: "Dement3d", bpm: "130", day: "",
    id: "556567543", artistId: "513230550", albumId: "556567529", album: "The Last Vehicle - Single", copyright: "℗ 2012 Dement3d Records", position: 1, count: 3, ms: 194879
  }],
  ["aa012395cd7c490f581f5a226413a027fa05169a7e71dc6a70949801fe272d83", {
    source: "techno_enrichment_v5_20260621.csv", style: "ambient_techno", artist: "Locust", song: "No-One In The World", label: "Apollo", bpm: "118", day: "",
    id: "1876627243", artistId: "1646313", albumId: "1876626856", album: "Morning Light", copyright: "℗ 1997 Apollo Records", position: 8, count: 19, ms: 398067
  }],
  ["fc04504eb984d45e6df62769c4f02d2bb4812e0cd16e562874e39ed30a42399f", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "Olly James", song: "Movin' Too Fast", label: "Revealed Recordings", bpm: "", day: "2019-08-21",
    id: "1474490557", artistId: "680151408", albumId: "1474490554", album: "Movin' Too Fast - Single", copyright: "℗ 2019 Revealed Music B.V.", position: 1, count: 2, ms: 189375
  }],
  ["1f68bbf003aa28dd23c7cc8c6e558dba520aa1cdcd88826214f7a0ad15dd1cbe", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "Sandro Silva, Max Adrian & Meikle", song: "Activate", label: "Revealed Recordings", bpm: "", day: "2019-12-04",
    id: "1487792183", artistId: "336752588", albumId: "1487792182", album: "Activate - Single", copyright: "℗ 2019 Revealed Music B.V.", position: 1, count: 2, ms: 177187
  }],
  ["fbe256620bc0407d279c8ad32634b31d5a2af112557db1712567de34e3822807", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "SaberZ", song: "Take On The World", label: "Revealed Recordings", bpm: "", day: "2019-10-11",
    id: "1479666515", artistId: "1065571857", albumId: "1479666514", album: "Take on the World - Single", copyright: "℗ 2019 Revealed Music B.V.", position: 1, count: 2, ms: 186923
  }],
  ["42ebcba704ad46e7184f6ab0d32fb3170621d8e553f73ef8008cedf95e27d2f3", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "Subliminals, New Blood & GAAZ", song: "Big Sound", label: "Revealed Recordings", bpm: "", day: "2021-07-16",
    id: "1573770326", artistId: "439951060", albumId: "1573770325", album: "Big Sound - Single", copyright: "℗ 2021 Revealed Music B.V.", position: 1, count: 2, ms: 146755
  }],
  ["774e714404832181bd3927ce5eded4827632a90cf3e1938a623df49a0cef6739", {
    source: "electronic_label_v24_20261105", style: "big_room_house", artist: "D3FAI & NGD Project", song: "Rockin", label: "Revealed Recordings", bpm: "", day: "2020-04-08",
    id: "1503153828", artistId: "1116564273", albumId: "1503153826", album: "Rockin - Single", copyright: "℗ 2020 Revealed Music B.V.", position: 1, count: 2, ms: 193594
  }],
  ["4384e12a41da44018199a2fb79c983f34de78fd3e7ba8084ca55c11740251f59", {
    source: "techno_enrichment_v5_20260621.csv", style: "tribal_techno", artist: "Marco Lenzi", song: "Taboo", label: "Molecular", bpm: "136", day: "",
    id: "1577966911", artistId: "156706999", albumId: "1577966910", album: "Taboo - Single", copyright: "℗ 2021 Molecular Recordings", position: 1, count: 2, ms: 403921
  }],
  ["51247e98939cb7201f03ce4792cb2ce24f27f73b6f59eee7b0b357ca54b904a4", {
    source: "techno_enrichment_v3_20260621.csv", style: "hypnotic_techno", artist: "Wata Igarashi", song: "Question and Answer", label: "The Bunker New York", bpm: "128", day: "",
    id: "1363112293", artistId: "269348766", albumId: "1363112160", album: "Question and Answer - EP", copyright: "℗ 2018 The Bunker New York", position: 3, count: 4, ms: 357800
  }],
  ["5e6fe59612157b5936b30e03665bfd6c0a42b7727562313027beadb98aaaff52", {
    source: "techno_enrichment_v5_20260621.csv", style: "tribal_techno", artist: "Paco Osuna", song: "Atopisimo", label: "Plus 8", bpm: "132", day: "",
    id: "1488552290", artistId: "136038933", albumId: "1488552289", album: "Four - EP", copyright: "℗ 2011 Plus 8 Records", position: 1, count: 4, ms: 415500
  }],
  ["ff79a3058f1e9c888b80cb75e92a3caf0a6a84377badd4b5c7a2a59ee65e3379", {
    source: "techno_enrichment_v5_20260621.csv", style: "tribal_techno", artist: "Inigo Kennedy", song: "Cathedral", label: "Token", bpm: "136", day: "",
    id: "593477229", artistId: "156702014", albumId: "593477165", album: "Cathedral - EP", copyright: "℗ 2013 Token / N.E.W.S.", position: 1, count: 3, ms: 449960
  }],
  ["5f1f577237af1bde402ea434f9cb1a9d75b083604f88b665f5d73e62f00a7b05", {
    source: "techno_enrichment_v3_20260621.csv", style: "detroit_techno", artist: "Rhythim Is Rhythim", song: "Strings of Life", label: "Transmat", bpm: "122", day: "",
    id: "6832558583", artistId: "409591673", albumId: "6832558581", album: "The Strings Of Life EP - Single", copyright: "℗ 1987 Transmat", position: 1, count: 3, ms: 454500
  }],
]);

// Always validate the returned source with validateAppleBinding, which
// recomputes the digest before the preview can enter the catalog.
export function withReviewedAppleDuration(row, binding) {
  const edition = editions.get(binding?.proof?.bindingSha256);
  if (!edition) return row;
  if (!row || row.duration_sec || row.recording_id ||
      ['source', 'style', 'artist', 'song', 'label'].some(k => row[k] !== edition[k]) ||
      (row.bpm || '') !== edition.bpm || (row.release_date || '') !== edition.day ||
      binding.id !== edition.id || binding.artistId !== edition.artistId ||
      binding.durationSeconds !== edition.ms / 1000 ||
      !new URL(binding.recordingUrl).pathname.endsWith('/' + edition.albumId)) {
    throw new Error('Conflicting reviewed Apple edition: ' + binding.id);
  }
  return { ...row, duration_sec: String(edition.ms / 1000) };
}
