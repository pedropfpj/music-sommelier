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
  const style = (id, universe, labels, descriptions, aliases = [], release = "20261209") => ({
    id, universe, family: universe, webOnly: true,
    labels: { pt: labels[0], en: labels[1], es: labels[2] },
    descriptions: { pt: descriptions[0], en: descriptions[1], es: descriptions[2] },
    aliases, catalogPath: `data/${id.replaceAll("_", "-")}-genre-reviewed-${release}.json`
  });
  const group = (id, labels, styles) => ({ id, labels: { pt: labels[0], en: labels[1], es: labels[2] }, styles });
  const groups = [
    group("hip_hop_rap", ["Hip-Hop / Rap", "Hip-Hop / Rap", "Hip-Hop / Rap"], [
      style("hip_hop", "hip_hop_rap", ["Hip-Hop", "Hip-Hop", "Hip-Hop"], ["Rimas, beats e diferentes vozes do hip-hop.", "Rhymes, beats and different voices in hip-hop.", "Rimas, beats y distintas voces del hip-hop."], ["hip hop", "hiphop", "hip-hop", "rap"]),
      style("rap_brasileiro", "hip_hop_rap", ["Rap brasileiro", "Brazilian Rap", "Rap brasileño"], ["Rimas e beats de artistas do rap brasileiro.", "Rhymes and beats from Brazilian rap artists.", "Rimas y beats de artistas del rap brasileño."], ["rap nacional", "hip hop brasileiro", "brazilian rap"]),
      style("west_coast_hip_hop", "hip_hop_rap", ["West Coast Hip-Hop", "West Coast Hip-Hop", "Hip-hop de la Costa Oeste"], ["Da Califórnia, linhas de baixo elásticas, sintetizadores e rimas cadenciadas.", "California rap with elastic bass lines, synths and laid-back flows.", "Rap de California con bajos elásticos, sintetizadores y rimas pausadas."], ["west coast rap", "west coast hip hop", "rap da costa oeste"], "20261217"),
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
      style("mpb", "brazilian", ["MPB", "MPB", "MPB"], ["Canções e diferentes vozes da música popular brasileira.", "Songs and different voices in Brazilian popular music.", "Canciones y distintas voces de la música popular brasileña."], ["musica popular brasileira", "brazilian popular music"]),
      style("samba", "brazilian", ["Samba", "Samba", "Samba"], ["Percussão, canto e balanço do samba.", "Percussion, singing and the swing of samba.", "Percusión, canto y el ritmo del samba."]),
      style("bossa_nova", "brazilian", ["Bossa Nova", "Bossa Nova", "Bossa Nova"], ["Violões, melodias e harmonias da bossa nova.", "Guitars, melodies and harmonies of bossa nova.", "Guitarras, melodías y armonías de la bossa nova."], ["bossa"]),
      style("forro", "brazilian", ["Forró", "Forró", "Forró"], ["Sanfona, canto e ritmos do forró.", "Accordion, singing and rhythms of forró.", "Acordeón, canto y ritmos del forró."], ["forró", "forro brasileiro"]),
      style("sertanejo", "brazilian", ["Sertanejo", "Sertanejo", "Sertanejo"], ["Vozes e canções em diferentes caminhos do sertanejo.", "Voices and songs across different shades of sertanejo.", "Voces y canciones en distintos caminos del sertanejo."]),
      style("pagode", "brazilian", ["Pagode", "Pagode", "Pagode"], ["Cavaquinho, tantã e refrões para cantar em roda.", "Cavaquinho, tantã drums and singalong choruses from Brazil.", "Cavaquinho, tantán y estribillos para cantar en rueda."], ["pagode brasileiro", "pagode romântico"], "20261217")
    ]),
    group("latin_caribbean", ["Latina / Caribe", "Latin / Caribbean", "Latina / Caribe"], [
      style("reggaeton", "latin_caribbean", ["Reggaeton", "Reggaeton", "Reggaetón"], ["Batidas e vozes do reggaeton.", "Beats and voices from reggaeton.", "Ritmos y voces del reggaetón."], ["reggaetón"]),
      style("salsa", "latin_caribbean", ["Salsa", "Salsa", "Salsa"], ["Percussão, metais e vozes da salsa.", "Percussion, brass and voices of salsa.", "Percusión, metales y voces de la salsa."])
    ]),
    group("folk_country_traditional", ["Folk / Country", "Folk / Country", "Folk / Country"], [
      style("folk", "folk_country_traditional", ["Folk", "Folk", "Folk"], ["Histórias, vozes e instrumentos acústicos.", "Stories, voices and acoustic instruments.", "Historias, voces e instrumentos acústicos."]),
      style("country", "folk_country_traditional", ["Country", "Country", "Country"], ["Canções e diferentes vozes do country.", "Songs and different voices in country music.", "Canciones y distintas voces del country."]),
      style("folk_rock", "folk_country_traditional", ["Folk Rock", "Folk Rock", "Folk Rock"], ["Histórias cantadas ao violão com a energia de uma banda de rock.", "Acoustic storytelling backed by the energy of a rock band.", "Historias en guitarra acústica con la energía de una banda de rock."], ["folk-rock", "rock folk"], "20261217")
    ]),
    group("african_global", ["Afrobeats", "Afrobeats", "Afrobeats"], [
      style("afrobeats", "african_global", ["Afrobeats", "Afrobeats", "Afrobeats"], ["Grooves, melodias e vozes do afrobeats.", "Grooves, melodies and voices in afrobeats.", "Grooves, melodías y voces del afrobeats."])
    ]),
    group("metal", ["Metal / Pop Punk", "Metal / Pop Punk", "Metal / Pop Punk"], [
      style("metal", "rock_metal", ["Metal", "Metal", "Metal"], ["Riffs, bateria e diferentes vozes do metal.", "Riffs, drums and different voices in metal.", "Riffs, batería y distintas voces del metal."]),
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
    hip_hop: ["alternative_hip_hop", "west_coast_hip_hop", "rap_brasileiro"],
    rap_brasileiro: ["hip_hop", "alternative_hip_hop", "west_coast_hip_hop"],
    alternative_hip_hop: ["hip_hop", "rap_brasileiro", "neo_soul", "trip_hop", "west_coast_hip_hop"],
    west_coast_hip_hop: ["hip_hop", "alternative_hip_hop", "funk_soul", "rap_brasileiro"],
    reggae: ["roots_reggae", "ska", "dub", "dancehall"],
    roots_reggae: ["reggae", "dub", "ska"],
    ska: ["reggae", "roots_reggae", "dancehall"],
    dub: ["roots_reggae", "reggae", "dub_techno", "ambient_dub"],
    dancehall: ["reggae", "reggaeton", "ska"],
    pop: ["rnb", "neo_soul", "electronic_dance_pop"],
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
    mpb: ["bossa_nova", "samba", "pagode"],
    samba: ["pagode", "mpb", "bossa_nova"],
    pagode: ["samba", "mpb", "bossa_nova"],
    bossa_nova: ["mpb", "samba", "jazz_vocal", "jazz"],
    sertanejo: ["forro", "country"],
    forro: ["sertanejo", "mpb"],
    folk: ["folk_rock", "country"],
    country: ["folk", "folk_rock"],
    folk_rock: ["folk", "classic_rock", "indie_rock", "country"],
    metal: ["thrash_metal", "hard_rock"],
    thrash_metal: ["metal", "hard_rock", "punk"],
    pop_punk: ["punk", "alternative_rock", "indie_rock"],
    punk: ["pop_punk", "post_punk", "alternative_rock"],
    rock: ["classic_rock", "alternative_rock", "hard_rock", "indie_rock"],
    alternative_rock: ["indie_rock", "grunge", "rock", "pop_punk"],
    indie_rock: ["alternative_rock", "folk_rock", "shoegaze"],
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
  return freeze({ version: "20261217discovery43", source: "web_genres_reviewed_20261209", requiredTags, groups, related });
});
