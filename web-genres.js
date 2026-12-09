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
  const style = (id, universe, labels, descriptions, aliases = []) => ({
    id, universe, family: universe, webOnly: true,
    labels: { pt: labels[0], en: labels[1], es: labels[2] },
    descriptions: { pt: descriptions[0], en: descriptions[1], es: descriptions[2] },
    aliases, catalogPath: `data/${id.replaceAll("_", "-")}-genre-reviewed-20261209.json`
  });
  const group = (id, labels, styles) => ({ id, labels: { pt: labels[0], en: labels[1], es: labels[2] }, styles });
  const groups = [
    group("hip_hop_rap", ["Hip-Hop / Rap", "Hip-Hop / Rap", "Hip-Hop / Rap"], [
      style("hip_hop", "hip_hop_rap", ["Hip-Hop", "Hip-Hop", "Hip-Hop"], ["Rimas, beats e diferentes vozes do hip-hop.", "Rhymes, beats and different voices in hip-hop.", "Rimas, beats y distintas voces del hip-hop."], ["hip hop", "hiphop", "hip-hop", "rap"]),
      style("rap_brasileiro", "hip_hop_rap", ["Rap brasileiro", "Brazilian Rap", "Rap brasileño"], ["Rimas e beats de artistas do rap brasileiro.", "Rhymes and beats from Brazilian rap artists.", "Rimas y beats de artistas del rap brasileño."], ["rap nacional", "hip hop brasileiro", "brazilian rap"])
    ]),
    group("reggae_dub", ["Reggae / Dub", "Reggae / Dub", "Reggae / Dub"], [
      style("reggae", "reggae_dub", ["Reggae", "Reggae", "Reggae"], ["Explore diferentes vozes e caminhos do reggae.", "Explore different voices and directions in reggae.", "Explora distintas voces y caminos del reggae."]),
      style("roots_reggae", "reggae_dub", ["Roots Reggae", "Roots Reggae", "Roots Reggae"], ["Grooves de raiz e vozes marcantes do reggae.", "Roots grooves and distinctive reggae voices.", "Grooves de raíz y voces destacadas del reggae."], ["reggae roots", "roots"]),
      style("dub", "reggae_dub", ["Dub", "Dub", "Dub"], ["Baixos profundos, ecos e experimentação de estúdio.", "Deep bass, echoes and studio experimentation.", "Bajos profundos, ecos y experimentación de estudio."], ["reggae dub"]),
      style("dancehall", "reggae_dub", ["Dancehall", "Dancehall", "Dancehall"], ["Riddims e vozes voltados para a pista.", "Riddims and voices made for the dance floor.", "Riddims y voces para la pista de baile."])
    ]),
    group("pop_soul", ["Pop / R&B / Soul / Funk", "Pop / R&B / Soul / Funk", "Pop / R&B / Soul / Funk"], [
      style("pop", "pop", ["Pop", "Pop", "Pop"], ["Melodias e refrões em diferentes caminhos do pop.", "Melodies and choruses across different shades of pop.", "Melodías y estribillos en distintos caminos del pop."]),
      style("rnb", "rnb_soul_funk", ["R&B", "R&B", "R&B"], ["Vozes expressivas, grooves e melodias de R&B.", "Expressive voices, grooves and R&B melodies.", "Voces expresivas, grooves y melodías de R&B."], ["r&b", "rhythm and blues", "r n b"]),
      style("soul", "rnb_soul_funk", ["Soul", "Soul", "Soul"], ["Interpretações vocais e grooves cheios de expressão.", "Expressive vocal performances and soulful grooves.", "Interpretaciones vocales y grooves llenos de expresión."]),
      style("funk_soul", "rnb_soul_funk", ["Funk / Soul", "Funk / Soul", "Funk / Soul"], ["Baixo, bateria e grooves do funk e soul.", "Bass, drums and grooves from funk and soul.", "Bajo, batería y grooves del funk y soul."], ["classic funk", "funk americano", "american funk"])
    ]),
    group("jazz_blues", ["Jazz / Blues", "Jazz / Blues", "Jazz / Blues"], [
      style("jazz", "jazz_blues", ["Jazz", "Jazz", "Jazz"], ["Instrumentos, vozes e improvisação em diferentes formações.", "Instruments, voices and improvisation across different ensembles.", "Instrumentos, voces e improvisación en distintas formaciones."]),
      style("blues", "jazz_blues", ["Blues", "Blues", "Blues"], ["Guitarras, vozes e histórias do blues.", "Guitars, voices and stories from the blues.", "Guitarras, voces e historias del blues."])
    ]),
    group("brazilian", ["Música brasileira", "Brazilian Music", "Música brasileña"], [
      style("mpb", "brazilian", ["MPB", "MPB", "MPB"], ["Canções e diferentes vozes da música popular brasileira.", "Songs and different voices in Brazilian popular music.", "Canciones y distintas voces de la música popular brasileña."], ["musica popular brasileira", "brazilian popular music"]),
      style("samba", "brazilian", ["Samba", "Samba", "Samba"], ["Percussão, canto e balanço do samba.", "Percussion, singing and the swing of samba.", "Percusión, canto y el ritmo del samba."]),
      style("bossa_nova", "brazilian", ["Bossa Nova", "Bossa Nova", "Bossa Nova"], ["Violões, melodias e harmonias da bossa nova.", "Guitars, melodies and harmonies of bossa nova.", "Guitarras, melodías y armonías de la bossa nova."], ["bossa"]),
      style("forro", "brazilian", ["Forró", "Forró", "Forró"], ["Sanfona, canto e ritmos do forró.", "Accordion, singing and rhythms of forró.", "Acordeón, canto y ritmos del forró."], ["forró", "forro brasileiro"]),
      style("sertanejo", "brazilian", ["Sertanejo", "Sertanejo", "Sertanejo"], ["Vozes e canções em diferentes caminhos do sertanejo.", "Voices and songs across different shades of sertanejo.", "Voces y canciones en distintos caminos del sertanejo."])
    ]),
    group("latin_caribbean", ["Latina / Caribe", "Latin / Caribbean", "Latina / Caribe"], [
      style("reggaeton", "latin_caribbean", ["Reggaeton", "Reggaeton", "Reggaetón"], ["Batidas e vozes do reggaeton.", "Beats and voices from reggaeton.", "Ritmos y voces del reggaetón."], ["reggaetón"]),
      style("salsa", "latin_caribbean", ["Salsa", "Salsa", "Salsa"], ["Percussão, metais e vozes da salsa.", "Percussion, brass and voices of salsa.", "Percusión, metales y voces de la salsa."])
    ]),
    group("folk_country_traditional", ["Folk / Country", "Folk / Country", "Folk / Country"], [
      style("folk", "folk_country_traditional", ["Folk", "Folk", "Folk"], ["Histórias, vozes e instrumentos acústicos.", "Stories, voices and acoustic instruments.", "Historias, voces e instrumentos acústicos."]),
      style("country", "folk_country_traditional", ["Country", "Country", "Country"], ["Canções e diferentes vozes do country.", "Songs and different voices in country music.", "Canciones y distintas voces del country."])
    ]),
    group("african_global", ["Afrobeats", "Afrobeats", "Afrobeats"], [
      style("afrobeats", "african_global", ["Afrobeats", "Afrobeats", "Afrobeats"], ["Grooves, melodias e vozes do afrobeats.", "Grooves, melodies and voices in afrobeats.", "Grooves, melodías y voces del afrobeats."])
    ]),
    group("metal", ["Metal", "Metal", "Metal"], [
      style("metal", "rock_metal", ["Metal", "Metal", "Metal"], ["Riffs, bateria e diferentes vozes do metal.", "Riffs, drums and different voices in metal.", "Riffs, batería y distintas voces del metal."])
    ]),
    group("classical", ["Clássica", "Classical", "Clásica"], [
      style("classical", "classical", ["Música clássica", "Classical Music", "Música clásica"], ["Obras e interpretações para instrumentos, vozes e orquestra.", "Works and performances for instruments, voices and orchestra.", "Obras e interpretaciones para instrumentos, voces y orquesta."], ["classica", "clássica", "clasica", "clásica", "erudita"])
    ])
  ];
  const freeze = value => {
    Object.values(value).forEach(child => { if (child && typeof child === "object") freeze(child); });
    return Object.freeze(value);
  };
  return freeze({ version: "20261209genredepth3", source: "web_genres_reviewed_20261209", requiredTags, groups });
});
