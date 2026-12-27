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
