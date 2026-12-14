// Offline, row-specific review of complete credits. This ledger is closed:
// no global alias expansion, approximate name search, or inferred edition.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { norm, parseLine, trackShape } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const selection = 'reviewed_complete_credit';
const key = r => JSON.stringify([r.style, r.artist, r.song]);
const byRow = new Map();
const csvFiles = new Map();

// CSV path and physical line, original style/artist/title, full Apple artist/title,
// release, genre, artist ID, track ID, collection ID, duration (ms), release day,
// and optional reviewed Apple trackExplicitness for album-specific matching.
for (const [csv, csvLine, style, artist, song, artistName, trackName, collectionName,
  primaryGenreName, artistId, trackId, collectionId, trackTimeMillis, day, explicit] of [
  ["data/verified_track_expansion_v5.csv", 1136, "brazilian_funk", "MC Kevin o Chris", "Biquini Cavadinho", "MC Kevin O Chris, MC Vitinho Avassalador & DJ CZ", "Biquini Cavadinho", "Biquini Cavadinho - Single", "Latin", 1430297563, 1876985724, 1876985722, 112615, "2026-02-06"],
  ["data/verified_track_expansion_v5.csv", 232, "hard_trance", "Kai Tracid", "Mockmoon (Peace, Love, XTC)", "Kai Tracid & Genlog", "Mockmoon (Peace, Love, XTC)", "Mockmoon (Peace, Love, XTC) - Single", "Techno", 17503195, 1757602723, 1757602719, 368120, "2022-08-05"],
  ["data/verified_track_expansion_v10.csv", 789, "rawstyle", "Crypsis", "Get Hit (Alpha² Remix)", "Crypsis & Sasha F", "Get Hit (Alpha² Remix) [feat. Sasha F]", "Get Hit (Alpha² Remix) - Single", "Dance", 291840596, 1195184852, 1195184176, 179264, "2016-08-05"],
  ["data/underrepresented_subgenre_expansion_v18_20260820.csv", 256, "latin_house", "Jude & Frank", "Oxum", "Jude & Frank & Sandgino", "Oxum", "Oxum - Single", "House", 1093146050, 1765459506, 1765459505, 206400, "2024-09-27"],
  ["data/underrepresented_subgenre_expansion_v18_20260820.csv", 257, "latin_house", "Jude & Frank", "Pra não dizer que não falei das flores", "Jude & Frank & Raul Mendes", "Pra não dizer que não falei das flores (feat. Bricia Helen)", "Pra não dizer que não falei das flores (feat. Bricia Helen) - Single", "House", 1093146050, 1437134164, 1437134162, 339840, "2018-10-15"],
  ["data/underrepresented_subgenre_expansion_v18_20260820.csv", 258, "latin_house", "Jude & Frank", "Werk", "Jude & Frank & Niine", "Werk", "Werk - Single", "House", 1093146050, 6790978866, 6790978860, 154688, "2026-07-31"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 732, "mainstage_techno", "Eli Brown", "Pulling Me Back", "Eli Brown & Siege", "Pulling Me Back (feat. Lovlee)", "Pulling Me Back (feat. Lovlee) - Single", "Dance", 1470125119, 1564505114, 1564505013, 198750, "2021-05-21"],
  ["data/verified_track_expansion_v6.csv", 261, "peak_time_techno", "Surgeon", "THX-1139 (Level) (2014 Remaster)", "Surgeon", "THX-1139 (Level) [2014 Remaster]", "Rare Tracks 1995-1996 (2014 Remaster) - EP", "Electronic", 1282770140, 1285341880, 1285339378, 348306, "2015-06-08"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1102, "tribal_house", "Danny Tenaglia", "Music Is The Answer (Dancin' & Prancin')", "Danny Tenaglia", "Music Is The Answer (Dancin' & Prancin') [feat. Celeda]", "Tourism", "Electronic", 1008754, 1444141297, 1444141283, 548400, "1998-05-19"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 74, "balearic_trance", "Energy 52", "Aria", "Dancing Minds, Cygnus X & Energy 52", "Aria", "Aria - Single", "Electronic", 1585907261, 1585908571, 1585908570, 131896, "2021-09-30"],
  ["data/electronic_artist_diversity_v24_20261105.csv", 191, "ballroom_vogue_beats", "Half OFFF", "Big Choon", "HALF OFFF, Half Queen & STATE OFFF", "BIG CHOON", "BIG CHOON - Single", "Electronic", 1865588842, 1866262449, 1866262448, 272635, "2026-02-13"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 261, "dark_ambient", "Raison d'etre", "Dreams Essence", "Raison d'Être", "Dreams Essence", "Within the Depths of Silence and Phormations (Sublime Edition)", "Electronic", 206426892, 1834501146, 1834501030, 498973, "2025-05-21"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 263, "dark_ambient", "Raison d'etre", "Sophrosyne", "Raison d'Être", "Sophrosyne", "Enthraled By the Wind of Lonelienes", "Alternative", 206426892, 260643629, 260642740, 213240, "1994-01-01"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 264, "dark_ambient", "Raison d'etre", "The Wasteland", "Raison d'Être", "The Wasteland", "The Empty Hollow Unfolds", "Alternative", 206426892, 260643398, 260642805, 567867, "2000-01-01"],
  ["data/cosmic_crew_2026_playable_tracks.csv", 4, "dark_psy", "Umber Vamber", "Dark Times", "Umber Vamber & Phagos Sonus", "Dark Times", "Paradigma: Galactic Darkness", "Trance", 651774296, 1756686913, 1756686900, 426628, "2024-07-11"],
  ["data/cosmic_crew_2026_playable_tracks.csv", 2, "dark_psy", "Umber Vamber", "Seeker", "Umber Vamber & Under The Roots", "Seeker", "Dunes of Illusion", "Trance", 651774296, 1770482553, 1770481942, 526452, "2024-09-30"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 451, "florida_breaks", "Baby Anne", "Bass Queen 2 (Baby Anne vs Dnf Vip Mix)", "Baby Anne", "Bass Queen 2 (feat. MC Flipside) [Baby Anne vs Dnf Vip Mix]", "Bass Switch", "Breakbeat", 2863406, 1351394731, 1351394651, 295340, "2018-02-23"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1010, "sambass", "Patife", "Made In Bahia", "DJ Patife", "Made In Bahia", "Na Estrada", "Worldwide", 199288794, 1170289745, 1170289511, 415280, "2006-01-01"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1147, "uk_hardcore", "Hixxy", "I Follow Rivers (Deep Sea Baby)", "Darren Styles & Hixxy", "I Follow Rivers (Deep Sea Baby) [feat. Jelle van Dael]", "I Follow Rivers (Deep Sea Baby) [feat. Jelle van Dael] - Single", "Dance", 103997555, 1632916707, 1632916697, 187500, "2022-07-15"],
  ["data/cosmic_crew_2026_playable_tracks.csv", 10, "dark_psy", "Phagos Sonus", "Phantom of the Opera (Ghost Project)", "Phagos Sonus, Mind Distortion System & Mind Oscillation", "Phantom of the Opera (Ghost Project)", "Theatre of the Dust", "Electronic", 844825512, 1364601040, 1364601021, 441000, "2014-03-28"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1003, "sambass", "DJ Marky", "LK (Carol Carolina Bela)", "DJ Marky & XRS", "Lk (Carol Carolina Bela) [feat. Stamina MC]", "In Rotation", "Electronic", 61338306, 1695713848, 1695713841, 329747, "2004-03-09"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1001, "sambass", "DJ Marky", "It's Alright, I Feel It", "DJ Marky & Makoto", "It's Alright, I Feel It (feat. Vanessa Freeman)", "It's Alright, I Feel It (feat. Vanessa Freeman) - Single", "Jungle/Drum'n'bass", 61338306, 6764544198, 1895826625, 270830, "2026-05-29"],
  ["data/underrepresented_subgenre_expansion_v18_20260820.csv", 447, "techstep", "Bad Company UK", "Beast Mode", "Jus Now & Bad Company UK", "Beast Mode (feat. Fatman Scoop)", "Ice Station Zero", "Electronic", 608951665, 1363226783, 1363226556, 260400, "2018-04-22"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 524, "piano_house", "Robin S", "Show Me Love", "Robin S.", "Show Me Love", "Show Me Love", "Pop", 189759310, 301002607, 301002604, 269440, "1990-10-13"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 250, "crossbreed", "Counterstrike", "Pentagram (Synthakt Remix)", "Counterstrike", "Pentagram (Synthakt Remix) [feat. Gein & Synthakt]", "Collaboration Continuum - EP", "Electronic", 103469072, 1292242893, 1292242885, 318171, "2017-10-05"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1031, "singeli", "Sisso", "Kazi Ipo", "Sisso & Maiko", "Kazi Ipo", "Singeli Ya Maajabu", "Electronic", 476585861, 1727199678, 1727199478, 354589, "2024-05-10"],
  ["data/verified_track_expansion_v5.csv", 399, "bass_house", "Curbi", "Like That", "Curbi & Eleganto", "Like That (feat. Janet Livv)", "Like That (feat. Janet Livv) - Single", "House", 973161812, 1704775191, 1704775190, 174198, "2023-10-06"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 336, "drumfunk", "Paradox", "The Light", "Seba & Paradox", "The Light (feat. Kirsty Hawkshaw)", "The Light / As If - Single", "Electronic", 1718766700, 1715538013, 1715538012, 351086, "2011-03-14"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 149, "big_room_house", "Dimitri Vegas & Like Mike", "Instagram", "Dimitri Vegas & Like Mike, David Guetta & Daddy Yankee", "Instagram (feat. Afro Bros & Natti Natasha)", "Instagram (feat. Afro Bros & Natti Natasha) - Single", "Dance", 1485761558, 1469538395, 1469538393, 184558, "2019-07-05"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 152, "big_room_house", "Dimitri Vegas & Like Mike", "Say My Name", "Dimitri Vegas & Like Mike & Regard", "Say My Name", "Say My Name - Single", "Dance", 1485761558, 1522283641, 1522283639, 159536, "2020-06-26"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 155, "big_room_house", "Dimitri Vegas & Like Mike", "YEAH", "Dimitri Vegas & Like Mike, W&W & Marnik", "YEAH", "YEAH - Single", "Electronic", 1485761558, 1796397487, 1796397481, 141552, "2025-03-14"],
  ["data/electronic_artist_diversity_v24_20261105.csv", 280, "deconstructed_club", "Sakr", "A/_v[a]n.’t-G_ard.’e", "Sakr & Muki", "A/_v[a]n.’t-G_ard.’e", "A/_v[a]n.’t-G_ard.’e - Single", "Electronic", 1431627347, 6817842229, 6817842228, 169544, "2026-10-30"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 435, "kuduro_eletronico", "Os Lambas", "Sobe", "Os Lambas & Dor de Cabeça", "Sobe", "Sobe - Single", "Worldwide", 1656577917, 1658445674, 1658445673, 230087, "2022-12-16"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 436, "kuduro_eletronico", "Os Lambas", "Sobe (Instrumental)", "Os Lambas", "Sobe (Instrumental) [feat. Dor de Cabeça]", "Sobe - Single", "Worldwide", 1656577917, 1658446008, 1658445673, 223295, "2022-12-16"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 773, "melodic_house", "Ben Bohmer", "Cappadocia", "Ben Böhmer", "Cappadocia (feat. Romain Garcia)", "Cappadocia (feat. Romain Garcia) - Single", "Dance", 794108530, 1834246710, 1834246556, 282064, "2020-09-10"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 777, "melodic_house", "Ben Bohmer", "Weightless (jamesjamesjames Remix)", "Ben Böhmer, Panama & jamesjamesjames", "Weightless (jamesjamesjames Remix)", "Weightless (jamesjamesjames Remix) - Single", "Dance", 794108530, 1709030521, 1709030514, 249780, "2021-04-09"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 65, "atmospheric_jungle", "PFM", "Words 2B Heard Meets the Western", "P.F.M. & MC Conrad", "Words 2B Heard Meets the Western", "Vocalist 01", "Electronic", 137165306, 595855936, 595855934, 446500, "2001-01-23"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 294, "future_house", "Lucas & Steve", "After Midnight (feat. Xoro)", "Lucas & Steve & Yves V", "After Midnight (feat. Xoro)", "After Midnight (feat. Xoro) - Single", "Dance", 435853728, 1661345717, 1661345716, 143526, "2023-01-27"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 465, "melodic_dubstep", "Said The Sky", "Affection", "Said The Sky & Origami", "Affection (feat. Jack Newsome)", "Wide - Eyed", "Electronic", 867638609, 1701059433, 1701059429, 253043, "2018-07-20"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 768, "melodic_dubstep", "Seven Lions", "Not Even Love", "Seven Lions & ILLENIUM", "Not Even Love (feat. Asdis)", "Not Even Love (feat. Asdis) - Single", "Dance", 461065242, 1736048763, 1736048757, 245538, "2024-03-22"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 769, "melodic_dubstep", "Seven Lions", "Strangers", "Seven Lions & Myon & Shane 54", "Strangers (feat. Tove Lo)", "Worlds Apart - EP", "Dance", 461065242, 1440850881, 1440850686, 204120, "2013-01-01"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 498, "nu_skool_breaks", "Krafty Kuts", "Dynamite Love (Krafty Kuts vs. Freestylers)", "Krafty Kuts, Freestylers & Dynamite MC", "Dynamite Love (Krafty Kuts vs. Freestylers)", "Dynamite Love - Single", "Breakbeat", 156125387, 1656545352, 1656545351, 216947, "2006-09-30"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 378, "edm_trap", "RL Grime", "Atoms (Said the Sky Remix)", "RL Grime", "Atoms (Said the Sky Remix) [feat. Jeremy Zucker]", "NOVA (The Remixes, Vol. 1)", "Dubstep", 583453223, 1694798961, 1694798025, 255117, "2018-12-05"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 105, "brostep", "Excision", "Rise", "Excision & Jessica Audiffred", "Rise (feat. Leah Culver)", "Rise (feat. Leah Culver) - Single", "Dubstep", 287726822, 1657763514, 1657763513, 222000, "2022-12-09"],
  ["data/verified_track_expansion_v5.csv", 623, "neurofunk", "Neonlight", "800-Pound Gorilla (2020 Remaster)", "Neonlight & Receptor", "800 - Pound Gorilla (2020 Remaster)", "Re - Masters Pt3 - EP", "Electronic", 328824396, 1524230102, 1524230099, 294693, "2020-07-09"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 177, "big_room_techno", "Maddix", "Mouth Go LaLa", "Armin van Buuren & Maddix", "Mouth Go Lala (feat. Caroline Roxy)", "Mouth Go Lala (feat. Caroline Roxy) - Single", "Techno", 17976294, 1872695058, 1872695057, 161200, "2026-02-13"],
  ["data/verified_track_expansion_v5.csv", 1130, "brazilian_funk", "Bonde do Tigrão", "Prisioneira (Dennis 2009)", "Bonde do Tigrão & DENNIS", "Prisioneira (Dennis 2009)", "Dennis das Antigas, Vol. 1", "Brazilian", 198512222, 1541710613, 1541710166, 178900, "2020-11-27"],
  ["data/verified_track_expansion_v10.csv", 855, "soulful_house", "Sandy Rivera", "You Work Hard For Your Enemy (Funkerman Remix)", "Sandy Rivera", "You Work Hard For Your Enemy (Funkerman Remix) [feat. Danii]", "You Work Hard For Your Enemy (Funkerman Remix) [feat. Danii] - Single", "House", 256556485, 1248383893, 1248382440, 260883, "2017-06-30"],
  ["data/electronic_artist_diversity_v24_20261105.csv", 144, "schranz", "MAZNOIZE", "AcidCor", "Maznoize & LATINCORE", "AcidCor", "M", "Dance", 1248479331, 6793774510, 6793774508, 189046, "2026-08-06"],
  ["data/verified_track_expansion_v10.csv", 18, "afro_house", "Hyenah", "Ezizweni (Nitefreak Remix)", "Hyenah", "Ezizweni (Nitefreak Remix) [feat. DJ Tira & Luke Ntombela]", "Ezizweni (Nitefreak Remix) [feat. DJ Tira & Luke Ntombela] - Single", "House", 840226080, 1741835753, 1741835751, 209508, "2024-04-26"],
  ["data/verified_track_expansion_v5.csv", 346, "afro_house", "Major League Djz", "Hlanya", "Major League DJz, Thatohatsi, Thabza De Soul & Moish", "Hlanya (feat. Untitled Audio)", "Hlanya (feat. Untitled Audio) - Single", "Dance", 1038459037, 1877094435, 1877094431, 362003, "2026-02-27"],
  ["data/verified_track_expansion_v5.csv", 351, "afro_house", "Major League Djz", "Slips Away", "Major League DJz, Piero Farho & Untitled Audio", "Slips Away", "Slips Away - Single", "Afro House", 1038459037, 6763297929, 1895252360, 190413, "2026-05-08"],
  ["data/verified_track_expansion_v5.csv", 344, "afro_house", "Sparrow & Barbossa", "ChanChan", "Sparrow & Barbossa & Jay Fase", "ChanChan", "This is Caribbean House, Vol.3", "House", 1405998318, 1719868748, 1719868745, 382005, "2024-01-12"],
  ["data/verified_track_expansion_v5.csv", 338, "afro_house", "Sparrow & Barbossa", "Fired Up (You Got Me So)", "Sparrow & Barbossa & Sparrow (CH)", "Fired Up (You Got Me So)", "Fired Up (You Got Me So) - Single", "House", 1405998318, 1732286982, 1732286981, 401951, "2024-03-08"],
  ["data/verified_track_expansion_v5.csv", 330, "afro_house", "Sparrow & Barbossa", "Nterini 2.0", "Sparrow & Barbossa, Luch & Fatoumata Diawara", "Nterini 2.0", "Nterini 2.0 - Single", "Afro House", 1405998318, 1792304111, 1792304109, 183415, "2025-02-21"],
  ["data/verified_track_expansion_v5.csv", 335, "afro_house", "Sparrow & Barbossa", "Pop Pop", "Sparrow & Barbossa & Von Boch", "Pop Pop (feat. KZ)", "Pop Pop (feat. KZ) - Single", "Dance", 1405998318, 1825858753, 1825858707, 180572, "2025-08-22"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 412, "euphoric_hardstyle", "Headhunterz", "Dragonborn part 3 (Oceans Apart)", "Headhunterz", "Dragonborn part 3 (Oceans Apart) [feat. Sian Evans]", "Dragonborn part 3 (Oceans Apart) [feat. Sian Evans] - Single", "Dance", 411671021, 1532268693, 1532268676, 210164, "2020-10-01"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 426, "euphoric_hardstyle", "Wildstylez", "XTC", "Showtek & Wildstylez", "XTC (feat. Jodapac)", "XTC (feat. Jodapac) - Single", "Electronic", 74062258, 1728392330, 1728392329, 214510, "2024-02-15"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 915, "progressive_edm", "Alesso", "I Wanna Know", "Alesso", "I Wanna Know (feat. Nico & Vinz)", "I Wanna Know (feat. Nico & Vinz) - Single", "Dance", 432464201, 1445060464, 1445060463, 240003, "2016-04-01"],
  ["data/cosmic_crew_2026_playable_tracks.csv", 39, "freeform", "At Work", "Leilao de Gado", "Futuristic Grow & At Work", "Leilão de Gado", "Futuristic Humans", "Electronic", 1523849794, 1679857817, 1679857329, 416576, "2023-04-05"],
  ["data/verified_track_expansion_v5.csv", 897, "riddim", "Subfiltronik", "Psycho (2013)", "Subfiltronik & Benzmixer", "Psycho (2013)", "Battle Royale, Vol. 1", "Dubstep", 423322490, 1081160211, 1081159524, 305336, "2014-10-07"],
  ["data/verified_track_expansion_v6.csv", 181, "hardcore", "Maissouille", "The Crooked Man (L'Etrange M.Redan Remix)", "Maissouille", "The Crooked Man (L'étrange M. Redan Remix)", "The Crooked Man (L'étrange M. Redan Remix) - Single", "Dance", 250035981, 1786072317, 1786071851, 185684, "2024-12-18"],
  ["data/verified_track_expansion_v6.csv", 186, "hardstyle", "D-Sturb", "Sacred Oath (Defqon.1 2026 Anthem)", "D-Sturb", "Sacred Oath (Defqon.1 2026 Anthem) [feat. E-Life]", "Sacred Oath (Defqon.1 2026 Anthem) [feat. E-Life] - Single", "Dance", 536658208, 1884894858, 1884894857, 298839, "2026-03-26"],
  ["data/verified_track_expansion_v8.csv", 441, "hardstyle", "Headhunterz", "Kundalini", "Headhunterz & Skytech", "Kundalini", "Kundalini - Single", "Electronica", 411671021, 1336611946, 1336611540, 187920, "2016-05-09"],
  ["data/verified_track_expansion_v8.csv", 461, "hardstyle", "Ran-D", "Not An Addict", "Ran-D & Psyko Punkz", "Not an Addict (feat. K's Choice)", "Not an Addict (feat. K's Choice) - Single", "Dance", 306620522, 1482765295, 1482765294, 230329, "2019-11-01"],
  ["data/verified_track_expansion_v6.csv", 155, "hard_techno", "Rrose", "DR2-1", "SØS Gunver Ryberg, Aïsha Devi, Rrose & Paula Temple", "DR2-1", "Decon / Recon #2 - EP", "Techno", 864226164, 1192041039, 1192040785, 359538, "2017-01-27"],
  ["data/verified_track_expansion_v5.csv", 464, "jackin_house", "DJ Sneak", "To the Bassline", "DJ Sneak & Murk", "To the Bassline (feat. Dreadlion & Leslie Cartaya)", "To the Bassline (feat. Dreadlion & Leslie Cartaya) - EP", "House", 4040231, 840786248, 840786172, 650322, "2014-04-28"],
  ["data/verified_track_expansion_v8.csv", 819, "trip_hop", "DJ Krush", "Slit of Cloud", "DJ Krush featuring Akira Sakata", "Slit of Cloud (feat. Akira Sakata)", "Jaku", "Electronic", 18241930, 158065055, 158064451, 385496, "2004-06-21"],
  ["data/verified_track_expansion_v8.csv", 848, "trip_hop", "Quantic", "Travelling Song", "Quantic & Alice Russell", "Travelling Song (feat. The Combo Bárbaro)", "Look Around the Corner (feat. The Combo Bárbaro)", "Electronica", 5054367, 1372413758, 1372413754, 284160, "2012-03-03"],
  ["data/verified_track_expansion_v8.csv", 372, "goa_trance", "Man With No Name", "Blast from the Past", "Krome Angels & Man With No Name", "Blast from the Past", "Modern Day Classics", "Trance", 311955785, 6782384142, 6782384013, 433573, "2009-01-01"],
  ["data/verified_track_expansion_v10.csv", 386, "gabber", "Mad Dog", "You Belong", "DJ Mad Dog & Gabber Eleganza", "You Belong", "Downtempo", "Hardcore", 285886900, 1665209733, 1665209732, 346174, "2023-02-01"],
  ["data/verified_track_expansion_v8.csv", 210, "frenchcore", "JKLL", "Le vague à l'âme", "JKLL & Creeds Hardside", "Le vague à l'âme (feat. Helen Ka)", "Le vague à l'âme (feat. Helen Ka) - Single", "Dance", 1463175758, 1632428778, 1632428777, 223200, "2022-07-15"],
  ["data/verified_track_expansion_v8.csv", 212, "frenchcore", "Le Bask", "Alice", "The Mastery & Le Bask", "Alice (feat. Mac Dyson)", "Alice (feat. Mac Dyson) - Single", "Hardcore", 295012842, 1478411766, 1478411764, 297071, "2019-09-10"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 485, "techno", "Slam", "Construct", "Amelie Lens & Slam", "Construct", "Louder Than Chaos Vol. 4 - Single", "Dance", 1078801898, 1594186680, 1594186471, 415968, "2021-12-03"],
  ["data/verified_track_expansion_v8.csv", 530, "melodic_techno", "Adriatique", "Miracle - RÜFÜS DU SOL Remix", "Adriatique, WhoMadeWho & RÜFÜS DU SOL", "Miracle (RÜFÜS DU SOL Remix)", "Miracle (RÜFÜS DU SOL Remix) - Single", "Electronic", 374559168, 1708453748, 1708453747, 503476, "2023-10-13"],
  ["data/verified_track_expansion_v8.csv", 581, "melodic_techno", "Patrice Baumel", "Nefertari", "WhoMadeWho & Patrice Bäumel", "Nefertari", "Nefertari - Single", "Dance", 332944048, 1834241985, 1834241980, 241161, "2021-03-25"],
  ["data/catalog_playable_depth_v16_20260622.csv", 485, "progressive_psy", "Berg", "Dugly Dagly", "Berg & Zanon", "Dugly Dagly (feat. Trio Mandili)", "Dugly Dagly (feat. Trio Mandili) - Single", "Trance", 1024939007, 1256253548, 1256253540, 323478, "2017-07-21"],
  ["data/catalog_playable_depth_v16_20260622.csv", 509, "progressive_psy", "Hi Profile", "Viking", "Hi Profile & Raz", "Viking (feat. Avaya)", "Viking (feat. Avaya) - Single", "Trance", 326276739, 1543706109, 1543706108, 349783, "2020-12-22"],
  ["data/catalog_playable_depth_v16_20260622.csv", 554, "progressive_psy", "Querox", "Phanga", "Phaxe & Querox", "Phanga (feat. David K)", "Phanga (feat. David K) - Single", "Trance", 270971214, 1734267225, 1734267219, 383462, "2024-03-15"],
  ["data/verified_track_expansion_v7.csv", 619, "progressive_psy", "Neelix", "Come Close", "Vini Vici & Neelix", "Come Close (feat. MKLA)", "Come Close (feat. MKLA) - Single", "Trance", 733134278, 1571487553, 1571487489, 194348, "2021-06-25"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 25, "house", "Blaze", "Most Precious Love", "Nico de Andrea, Blaze & UDAUFL", "Most Precious Love (feat. Barbara Tucker)", "Most Precious Love (feat. Barbara Tucker) - Single", "Afro House", 432921386, 1824425872, 1824425869, 189426, "2025-07-25"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 73, "house", "Crystal Waters", "Pride (In The Name Of Love)", "Crystal Waters, ZEE MACHINE & Dave Audé", "Pride (In the Name of Love) (feat. Andy Bell, Plumb, Sarah Potenza, Wyn Starks & Greg Gould)", "Pride (In the Name of Love) (feat. Andy Bell, Plumb, Sarah Potenza, Wyn Starks & Greg Gould) - Single", "Dance", 248109, 1746841294, 1746841293, 232130, "2024-05-29"],
  // Reviewed exact releases with explicitness checked across alternative editions.
  ["data/festival_2026_2027_recommendations_20260622.csv", 33, "electro_house", "Zedd", "Clarity", "Zedd", "Clarity (feat. Foxes)", "Clarity", "Dance", 368433979, 1440861976, 1440861402, 271707, "2012-10-02", "notExplicit"],
  ["data/electronic_artist_diversity_v24_20261105.csv", 330, "ghettotech", "DJ Pirna", "No No No", "DJ Pirna & Former City Records", "No No No", "The Day I Found Out That My Cat Only Has One Life", "Funk", 1455269885, 6800724952, 6800724431, 187920, "2026-10-02", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 873, "future_bass", "Flume", "Say It (Illenium Remix)", "Flume & ILLENIUM", "Say It (Illenium Remix) [feat. Tove Lo]", "Say It (Illenium Remix) [feat. Tove Lo] - Single", "Electronic", 4275634, 1188039282, 1188039166, 267200, "2017-01-13", "explicit"],
  ["data/verified_track_expansion_v5.csv", 887, "future_bass", "Flume", "The Difference (Extended)", "Flume", "The Difference (Extended) [feat. Toro y Moi]", "The Difference (Extended) [feat. Toro y Moi] - Single", "Electronic", 4275634, 1694792935, 1694792934, 237155, "2020-04-24", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 538, "ghettotech", "DJ Assault", "Ass-n-Titties", "DJ Assault", "Ass-n-Titties", "Greatest Hits, Vol. 1", "Dance", 4557933, 972920867, 972920866, 194717, "2011-10-30", "explicit"],
  ["data/verified_track_expansion_v5.csv", 840, "trap", "RL Grime", "Waiting", "RL Grime, What So Not & Skrillex", "Waiting", "Waiting - Single", "Downtempo", 583453223, 1169241448, 1169241319, 236351, "2016-11-03", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1094, "tribal_house", "Chus & Ceballos", "The Machines", "Mark Knight, Harry Romero & Chus & Ceballos", "The Machines (feat. Cevin Fisher)", "The Machines (feat. Cevin Fisher) - Single", "Dance", 214109161, 998974428, 998974419, 502976, "2015-06-22", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 621, "tropical_house", "Sam Feldt", "Crying On The Dancefloor", "Sam Feldt, Jonas Blue, Endless Summer & Violet Days", "Crying On The Dancefloor", "Crying On The Dancefloor - Single", "Pop", 890558420, 1675462994, 1675462993, 173009, "2023-03-17", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 622, "tropical_house", "Sam Feldt", "Memories", "Sam Feldt & Sofiloud", "Memories", "Memories - Single", "Pop", 890558420, 1709314449, 1709314439, 155410, "2023-10-20", "notExplicit"],
  ["data/festival_2026_2027_recommendations_20260622.csv", 35, "latin_house", "HUGEL", "Jamaican (Bam Bam)", "HUGEL & SOLTO (FR)", "Jamaican (Bam Bam)", "Jamaican (Bam Bam) - Single", "Afro House", 978839124, 1883679876, 1883679875, 156393, "2025-11-07", "notExplicit"],
  ["data/underrepresented_subgenre_expansion_v18_20260820.csv", 255, "latin_house", "Jude & Frank", "La Tarde", "Jude & Frank & ATCG", "La Tarde", "La Tarde - Single", "Dance", 1093146050, 1659090410, 1659090409, 163440, "2022-09-20", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 752, "makina", "Xavi Metralla", "Metramorphosis", "Xavi Metralla", "Metramorphosis", "Makina Anthology", "Dance", 158013822, 1838071357, 1838071143, 401733, "1994-01-01", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 25, "ambient_dub", "Sounds From The Ground", "Triangle", "Sounds from the Ground", "Triangle", "Kin Remastered", "Electronic", 5315226, 362157588, 362156672, 609161, "1995-01-01", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 654, "vocal_trance", "Emma Hewitt", "INTO MY ARMS", "Emma Hewitt & Miss Monique", "Into My Arms", "Into My Arms - EP", "Dance", 120874124, 1633021229, 1633021228, 295030, "2022-08-12", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 364, "edm", "Martin Garrix", "Like I Do", "David Guetta, Martin Garrix & Brooks", "Like I Do", "Like I Do - Single", "Dance", 5557599, 1346735451, 1346734443, 202500, "2018-02-22", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 365, "edm", "Martin Garrix", "Repeat It", "Martin Garrix & Ed Sheeran", "Repeat It", "Repeat It - Single", "Pop", 430932944, 6764277864, 1895713789, 191716, "2026-05-15", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 430, "eurodance", "2 Unlimited", "No Limit", "2 Unlimited", "No Limit", "No Limits", "Pop", 65632953, 1537984200, 1537984199, 224221, "1992-01-01", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 434, "eurodance", "2 Unlimited", "Twilight Zone", "2 Unlimited", "Twilight Zone", "Twilight Zone (Remixes, Pt. 1) - EP", "Dance", 65632953, 1603655337, 1603655336, 246675, "1992-02-24", "notExplicit"],
  ["data/electronic_artist_diversity_v24_20261105.csv", 315, "future_house", "Klangphonics", "Song for the Quiet Ones", "Klangphonics", "Song for the Quiet Ones (feat. Anna Metko)", "Zest", "House", 1357836412, 1891367708, 1891367702, 235602, "2026-10-30", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 490, "nu_skool_breaks", "Aquasky", "Boom!", "Aquasky & Masterblaster", "Boom!", "Boom! - Single", "Eletrônica", 18283502, 1283535893, 1283535385, 408760, "2005-01-01", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 301, "future_house", "Mike Williams", "Without You", "Mike Williams & felix jaehn", "Without You (feat. Jordan Shaw)", "Without You (feat. Jordan Shaw) - Single", "Dance", 1086257963, 1565346891, 1565346890, 150968, "2021-05-12", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 857, "nu_skool_breaks", "Stanton Warriors", "Bring Me Down", "Riordan & Stanton Warriors", "Bring Me Down", "Bring Me Down - Single", "House", 1517575029, 1787199038, 1787199037, 205485, "2024-06-28", "cleaned"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1035, "slap_house", "Dynoro", "In My Mind", "Dynoro & Gigi D'Agostino", "In My Mind", "In My Mind - Single", "Dance", 670385270, 1390113209, 1390112814, 184560, "2017-11-15", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1033, "slap_house", "Dynoro", "Calling", "Dynoro & Mike Demero", "Calling (feat. Sam Feldt)", "Calling (feat. Sam Feldt) - Single", "Dance", 670385270, 1819784551, 1819784245, 129959, "2025-06-27", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1041, "slap_house", "Imanbek", "Bang Bang", "Rita Ora & Imanbek", "Bang Bang", "Bang - EP", "Pop", 355898104, 1550946616, 1550946614, 179579, "2021-02-12", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1047, "slap_house", "Imanbek", "Sweet Dreams", "Alan Walker & Imanbek", "Sweet Dreams", "Sweet Dreams - Single", "Pop", 1062085272, 1569421372, 1569421369, 138819, "2021-06-11", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 1048, "slap_house", "Imanbek", "Too Much (feat. Usher)", "Marshmello & Imanbek", "Too Much (feat. Usher)", "Too Much (feat. Usher) - Single", "Pop", 980795202, 1535858667, 1535858657, 165704, "2020-10-23", "notExplicit"],
  ["data/festival_2026_2027_recommendations_20260622.csv", 36, "electronic_dance_pop", "BUNT.", "What If You Fly (Sweet Disposition)", "BUNT. & The Temper Trap", "What If You Fly (Sweet Disposition)", "What If You Fly (Sweet Disposition) - Single", "Dance", 1436090348, 1876421017, 1876421016, 323039, "2026-02-13", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 108, "bassline", "DJ Q", "Respect (feat. Killa P)", "Sikdope & DJ Q", "Respect (feat. Killa P)", "Respect (feat. Killa P) - Single", "Dubstep", 420690671, 1655038376, 1655038374, 173538, "2022-12-09", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 624, "hi_nrg", "Patrick Cowley", "Tech-No-Logical World", "Patrick Cowley", "Technological World (feat. Paul Parker)", "Patrick Cowley: The Ultimate Collection", "Dance", 39897882, 281225051, 281224983, 447667, "1983-01-01", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 697, "kuduro_eletronico", "Buraka Som Sistema", "Kalemba (Wegue Wegue)", "Buraka Som Sistema", "Kalemba (Wegue - Wegue) [feat. Pongolove]", "Black Diamond", "Afro House", 195511742, 1793165019, 1793165009, 237867, "2008-09-01", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 695, "kuduro_eletronico", "Buraka Som Sistema", "BaBaBa (Hangover)", "Chris Lorenzo, Marco Strous & Buraka Som Sistema", "BaBaBa (Hangover)", "BaBaBa (Hangover) - Single", "House", 621431022, 1833352962, 1833352931, 172385, "2025-09-05", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 758, "melodic_dubstep", "Illenium", "Fractures", "ILLENIUM", "Fractures (feat. Nevve)", "Awake", "Electronic", 645420096, 1701059382, 1701059375, 245250, "2017-02-06", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 771, "melodic_house", "Ben Bohmer", "Beyond Beliefs", "Ben Böhmer", "Beyond Beliefs", "Begin Again", "Dance", 794108530, 1572311603, 1572311601, 313587, "2021-07-07", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 775, "melodic_house", "Ben Bohmer", "Run Away", "Ben Böhmer & Tinlicker", "Run Away (feat. Felix Raphael)", "Run Away (feat. Felix Raphael) - Single", "Dance", 794108530, 1543384859, 1543384858, 262250, "2021-01-20", "notExplicit"],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 567, "retrowave", "The Midnight", "Neon Odyssey", "The Midnight & Avantris", "Neon Odyssey", "Neon Odyssey - Single", "Rock", 925515043, 6764341990, 1895740379, 291993, "2026-05-08", "notExplicit"],
  ["data/indietronica_bridge_enrichment_v1_20260704.csv", 11, "downtempo", "Maribou State", "Turnmills (Edit)", "Maribou State", "Turnmills (Edit)", "Turnmills - Single", "Electronic", 439754171, 1374465297, 1374464557, 201182, "2018-04-30", "notExplicit"],
  ["data/indietronica_bridge_enrichment_v1_20260704.csv", 9, "downtempo", "Tourist", "We Stayed Up All Night", "Tourist", "We Stayed Up All Night (feat. Ardyn)", "Wash - EP", "Electronic", 771214275, 1551188142, 1551188098, 265759, "2017-06-27", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 380, "edm_trap", "RL Grime", "Core", "RL Grime", "Core", "VOID", "Electronic", 583453223, 1439639892, 1439639759, 236800, "2014-07-15", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 279, "darksynth", "Carpenter Brut", "Eyes Without A Face (From The \"American Psycho\" Comic Series Soundtrack)", "Carpenter Brut", "Eyes Without A Face (From The \"American Psycho\" Comic Series Soundtrack) [feat. Kristoffer Rygg]", "American Psycho (From The \"American Psycho\" Comic Series Soundtrack)", "Soundtrack", 593656958, 1772350538, 1772350180, 250000, "2024-07-23", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 507, "soulful_house", "Kenny Dope", "Born Under Punches (The Heat Goes On)", "Kenny Dope", "Born Under Punches (The Heat Goes On) [feat. Róisín Murphy]", "Born Under Punches (The Heat Goes On) [feat. Róisín Murphy] - Single", "Dance", 213585291, 1831722956, 1831722944, 228067, "2025-08-26", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 329, "afro_house", "Sparrow & Barbossa", "Lean Into The Sunshine", "Sparrow & Barbossa, Young Saab & Sparrow (CH)", "Lean into the Sunshine", "Lean into the Sunshine - Single", "Afro House", 1405998318, 1722325143, 1722325142, 366829, "2024-01-26", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 421, "euphoric_hardstyle", "Wildstylez", "Shine A Light", "Hardwell & Wildstylez", "Shine a Light (feat. KiFi)", "Shine a Light (feat. KiFi) - Single", "Dance", 270486655, 1393007678, 1393007658, 196216, "2018-06-22", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 918, "progressive_edm", "Alesso", "Let Me Go", "Hailee Steinfeld & Alesso", "Let Me Go (feat. Florida Georgia Line & watt)", "Let Me Go (feat. Florida Georgia Line & watt) - Single", "Pop", 417571723, 1445046231, 1445046223, 174757, "2017-09-08", "notExplicit"],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 148, "big_room_house", "Dimitri Vegas & Like Mike", "Arcade Mammoth", "Dimitri Vegas & Like Mike, W&W & MOGUAI", "Arcade Mammoth", "Arcade Mammoth - Single", "Dance", 1485761558, 1415795834, 1415795597, 255938, "2018-07-26", "notExplicit"],
  ["data/festival_2026_2027_recommendations_20260622.csv", 13, "hard_techno", "Nico Moreno", "You Make Me Horny", "Nico Moreno & Laren", "You Make Me Horny", "You Make Me Horny - Single", "Dance", 1104056812, 1728278827, 1728278816, 294321, "2024-01-04", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 503, "hard_techno", "Rebekah", "Losing Grip", "Rebekah & Malke", "Losing Grip (feat. Mimi Barks)", "Industrial Mind", "Industrial", 696387690, 1888409870, 1888409862, 240000, "2026-05-29", "notExplicit"],
  ["data/festival_2026_2027_recommendations_20260622.csv", 10, "hard_techno", "Sara Landry", "Hands Up", "Sara Landry & Alt8", "Hands Up", "Hands Up - Single", "Hardcore", 1332641349, 6769777464, 6769777462, 205012, "2026-06-05", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 464, "hard_techno", "999999999", "Acid Blood", "999999999 & FLKN", "Acid Blood", "Acid Blood - Single", "Dance", 815253458, 1812887225, 1812886873, 211742, "2025-06-06", "notExplicit"],
  ["data/indietronica_bridge_enrichment_v1_20260704.csv", 8, "deep_house", "Elderbrook", "Numb (Joris Voorn Remix, Edit)", "Elderbrook", "Numb (Joris Voorn Remix) [Edit]", "Numb (Joris Voorn Remix) - Single", "Electronic", 736829657, 1505998003, 1505998002, 237865, "2020-03-06", "notExplicit"],
  ["data/verified_track_expansion_v8.csv", 56, "breakcore", "Squarepusher", "Coopers World", "Squarepusher", "Cooper's World", "Hard Normal Daddy", "Electronic", 4514377, 78495554, 78495631, 309800, "1997-04-28", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 1189, "frenchcore", "Sefa", "Flowing River", "Dr. Peacock & Sefa", "Flowing River", "Frenchcore Worldwide 02 - EP", "Alternative", 464767839, 1242033249, 1242033242, 242098, "2017-06-08", "notExplicit"],
  ["data/verified_track_expansion_v8.csv", 242, "frenchcore", "The Braindrillerz", "Remember My Name", "The Braindrillerz & Sirio", "Remember My Name", "HC Underground - EP", "Trance", 427828481, 591828538, 591828467, 279184, "2013-01-30", "notExplicit"],
  ["data/verified_track_expansion_v8.csv", 556, "melodic_techno", "Joris Voorn", "Don't Be Afraid", "Joris Voorn, Ferry Corsten & Moonman", "Don't Be Afraid", "Don't Be Afraid - Single", "Trance", 121949655, 1874618643, 1874618642, 186364, "2026-02-20", "notExplicit"],
  ["data/verified_track_expansion_v8.csv", 551, "melodic_techno", "Hunter/Game", "The Dreamers", "Hunter/Game, Øostil & Olympe", "The Dreamers (feat. Luvi)", "The Dreamers (feat. Luvi) - Single", "Techno", 478697525, 1716756732, 1716756727, 323987, "2023-11-24", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 520, "progressive_psy", "Klopfgeister", "Mad Ancestors", "Klopfgeister & Mind Void", "Mad Ancestors (feat. Jost H. Walter)", "Mad Ancestors (feat. Jost H. Walter) - Single", "Trance", 218090936, 1491575240, 1491575235, 344350, "2020-01-03", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 597, "progressive_psy", "Ilai", "Lift Me Up", "Static Movement & Ilai", "Lift Me Up (feat. Lydia)", "Voices from Heaven", "Trance", 335801354, 1730429897, 1730429617, 452571, "2020-02-03", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 651, "progressive_psy", "Static Movement", "The Gypsy Symphony", "Static Movement & Morten Granau", "The Gypsy Symphony (feat. Theona)", "Simin", "Trance", 335801354, 1730373714, 1730373711, 469565, "2019-02-25", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 151, "house", "Robin S", "Back It Up", "Robin S.", "Back It Up", "Show Me Love", "Pop", 189759310, 301002697, 301002604, 264333, "1993-06-15", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 153, "house", "Robin S", "It Must Be Love", "Robin S.", "It Must Be Love", "From Now On", "Pop", 189759310, 390328523, 390328521, 289413, "1997-05-23", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 154, "house", "Robin S", "Love for Love", "Robin S.", "Love for Love", "Show Me Love", "Pop", 189759310, 301002611, 301002604, 255147, "1993-06-15", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 157, "house", "Robin S", "Once in a Lifetime Love", "Robin S.", "Once In a Lifetime Love", "Show Me Love", "Pop", 189759310, 301002686, 301002604, 221293, "1993-06-15", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 35, "house", "Bob Sinclar", "Rock This Party (Everybody Dance Now)", "Bob Sinclar & Cutee B.", "Rock This Party (Everybody Dance Now) [feat. Dollarman, Big Ali & Makedah]", "Rock This Party (Everybody Dance Now) [feat. Dollarman, Big Ali & Makedah] - Single", "Dance", 14606058, 1727360629, 1727360418, 245467, "2006-07-11", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 61, "house", "Chez Damier", "Forever Monna", "Chez Damier & Stacey Pullen", "Forever Monna", "Movement - Torino Music Festival - Off Series (Issue I)", "Electronic", 62111681, 498772233, 498771974, 306027, "2011-11-30", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 109, "house", "Louie Vega", "Let It Go", "Louie Vega & The Martinez Brothers", "Let It Go (feat. Marc E. Bassy)", "Let It Go (feat. Marc E. Bassy) - EP", "Dance", 153848, 1783969468, 1783969467, 204227, "2019-11-15", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 429, "minimal_deep_tech", "Chris Stussy", "Breather", "Chris Stussy & S.A.M.", "Breather", "Get Together - EP", "Dance", 746159191, 1872667339, 1872667036, 465323, "2021-06-04", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 449, "minimal_deep_tech", "East End Dubs", "E3", "East End Dubs & Rich NxT", "E3", "The Four Slip EP", "Dance", 528879915, 1678149614, 1678149603, 472440, "2019-06-14", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 446, "minimal_deep_tech", "East End Dubs", "On A Wave", "East End Dubs & Jazzy", "On A Wave", "On A Wave - Single", "Dance", 528879915, 1876997693, 1876997689, 199385, "2026-03-06", "notExplicit"],
  ["data/verified_track_expansion_v5.csv", 448, "minimal_deep_tech", "East End Dubs", "Searching", "East End Dubs & Wheats", "Searching", "Searching - Single", "House", 528879915, 1775221237, 1775221235, 247385, "2024-11-01", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 729, "peak_time_techno", "Adam Beyer", "Simulator", "Adam Beyer & Green Velvet", "Simulator", "Simulator - Single", "Techno", 101672291, 1679956684, 1679956425, 220376, "2023-04-21", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 739, "peak_time_techno", "Bart Skils", "Can't Hear You", "Bart Skils & A.D.H.S.", "Can't Hear You", "Can't Hear You - Single", "Electronic", 250028585, 1831960471, 1831960469, 211765, "2025-08-22", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 742, "peak_time_techno", "Bart Skils", "Your Mind On Acid", "Bart Skils & Deniz Koyu", "Your Mind On Acid", "Your Mind On Acid - Single", "Electronic", 250028585, 6775467074, 6775466919, 202049, "2026-06-19", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 749, "peak_time_techno", "Drunken Kong", "Set It Right", "Bart Skils & DRUNKEN KONG", "Set It Right", "Sakura - Single", "Electronic", 250028585, 1765561677, 1765561396, 257143, "2024-09-13", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 755, "peak_time_techno", "Joyhauser", "Drop It Down", "Eli Brown & Joyhauser", "Drop It Down", "Drop It Down - Single", "House", 1453200399, 1716318591, 1716318313, 206000, "2023-12-08", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 205, "deep_techno", "Dino Sabatini", "Celeno", "Dino Sabatini & Luigi Tozzi", "Celeno", "Manticora - Single", "Techno", 303803416, 1215632198, 1215632076, 412815, "2017-04-21", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 218, "deep_techno", "Luigi Tozzi", "Trip No Trip", "Feral & Luigi Tozzi", "Trip No Trip", "Trip No Trip - EP", "Electronic", 1066762784, 1800739461, 1800739156, 409095, "2025-01-10", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 6, "afro_house", "Caiiro", "NGWINO", "Moojo, Caiiro & STARVING YET FULL", "Ngwino", "NGWINO - Single", "House", 1455483146, 1731153463, 1731153462, 517696, "2024-03-08", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 12, "afro_house", "Da Capo", "Secret ID", "Moojo & Da Capo", "Secret ID", "Secret ID - Single", "House", 1455483146, 1694375986, 1694375685, 415661, "2023-07-07", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 19, "afro_house", "Hyenah", "Not Enough", "Hyenah & Lazarusman", "Not Enough", "Not Enough - Single", "House", 840226080, 1518254229, 1518254227, 356089, "2020-07-10", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 20, "afro_house", "Hyenah", "The Balance", "Hyenah, Pablo Fierro & Lazarusman", "The Balance", "The Balance - Single", "Afro House", 840226080, 1628554743, 1628554742, 245717, "2022-06-24", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 431, "garage_house", "Dennis Ferrer", "Whisper", "Dennis Ferrer & Disciples", "Whisper (feat. James Yuill)", "Whisper (feat. James Yuill) - Single", "Dance", 5355855, 1783969708, 1783969707, 160020, "2021-01-22", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 450, "garage_house", "MK", "Next To Me", "Don Diablo & MK", "Next to Me (feat. Gaby Gerlis)", "Next to Me (feat. Gaby Gerlis) - Single", "House", 76849154, 1781965925, 1781965922, 185197, "2024-12-13", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 913, "uk_garage", "Interplanetary Criminal", "Contact", "Gorgon City & Interplanetary Criminal", "Contact", "Contact - Single", "Garage", 504531222, 1859706444, 1859706443, 187279, "2026-01-09", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 918, "uk_garage", "Sammy Virji", "Talk of the Town", "Fred again.., Sammy Virji & Reggie", "Talk of the Town", "Talk of the Town - Single", "Electronic", 1455262408, 1850443297, 1850443296, 193846, "2022-09-06", "explicit"],
  ["data/verified_track_expansion_v10.csv", 920, "uk_garage", "Y U QT", "Call My Name", "Y U QT & Jem Cooke", "Call My Name", "Call My Name - Single", "Electronic", 1483334013, 1882775542, 1882775541, 154500, "2026-03-27", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 458, "hi_tech", "AlpsCore", "Addictive Pictures", "ALPSCORE & NARKOTIKA", "Addictive Pictures", "Addictive Pictures - EP", "Trance", 1366020639, 1609442031, 1609442030, 674137, "2022-02-15", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 60, "dark_psy", "Phagos Sonus", "All Together", "Electrypnose, Umber Vamber, Phagos Sonus & Twisted Kala", "All Together", "DJURNIVERSE Festival", "Dance", 151646979, 1663464166, 1663464004, 499599, "2023-01-07", "notExplicit"],
  ["data/cosmic_crew_2026_playable_tracks.csv", 7, "dark_psy", "Umber Sonus", "El Kysh", "Umber Sonus, Under The Roots & Quantum Funnel", "El Kysh", "QUANTUM FOAM", "Trance", 1649804369, 1740379705, 1740378971, 586974, "2024-05-02", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 81, "dark_psy", "Umber Vamber", "Unexplained Mysteries", "Bethad & Umber Vamber", "Unexplained Mysteries", "Occult Illusions", "Dance", 1477715886, 1888992351, 1888992342, 398049, "2026-05-02", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 465, "hard_techno", "999999999", "No Limit", "999999999 & FLKN", "No Limit", "No Limit - Single", "Dance", 815253458, 1882043076, 1882043069, 219871, "2026-05-08", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 493, "hard_techno", "Klangkuenstler", "Sonne Geht Auf", "Klangkuenstler & Ski Aggu", "Sonne geht auf", "Sonne geht auf - Single", "Electronic", 497810051, 1843086398, 1843086395, 126538, "2025-10-10", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 880, "tribal_techno", "Ben Sims", "Effort 1", "ASSAILANTS, Ben Sims & Truncate", "Effort 1", "Chase Sequences - EP", "Dance", 1403437310, 1403437317, 1403437304, 353576, "2018-07-13", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 904, "tribal_techno", "The Advent", "Subjective Immortality", "Chris Liebing & The Advent", "Subjective Immortality", "Evolver", "Techno", 4382245, 1873359287, 1873359284, 320143, "2026-03-27", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 639, "jackin_house", "Inland Knights", "All Good", "Da Sunlounge & Inland Knights", "All Good", "5 Years of Borrowed Music", "Dance", 272405858, 826697581, 826696689, 397506, "2014-02-21", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 646, "jackin_house", "Phil Weeks", "Where U At?", "Phil Weeks featuring Derrick L. Carter", "Where U At? (Featuring Derrick L. Carter)", "Walking Sideways - EP", "Electronic", 140466542, 205615737, 205615532, 428733, "2006-12-01", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 315, "tech_house", "Shiba San", "Bring It Back", "Shiba San, CID & ALL U NEED", "Bring It Back", "Bring It Back - Single", "Dance", 758408397, 1750726829, 1750726827, 184219, "2024-06-28", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 198, "tech_house", "ANOTR", "Currency (Count On Me) (ft Cimafunk and PAMÉ)", "ANOTR", "Currency (Count On Me) [feat. Cimafunk & PAMÉ]", "On A Trip", "Dance", 1037517622, 1789395444, 1789395243, 197800, "2024-11-15", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 226, "tech_house", "Claude VonStroke", "Enthusiasm", "Claude VonStroke & Walker & Royce", "Enthusiasm", "Enthusiasm - Single", "Electronic", 74706784, 1714346878, 1714346875, 333812, "2021-07-23", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 227, "tech_house", "Claude VonStroke", "Getting Hot", "Claude VonStroke & EDDY M.", "Getting Hot", "Getting Hot - Single", "Electronic", 74706784, 1714354137, 1714353998, 230528, "2019-04-05", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 228, "tech_house", "Claude VonStroke", "Jolean", "Get Real, Claude VonStroke & Green Velvet", "Jolean", "Jolean - Single", "Dance", 1077372411, 1714500318, 1714500317, 193602, "2019-11-22", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 233, "tech_house", "Detlef", "Deep Dip", "Detlef & Dajae", "Deep Dip", "Deep Dip - Single", "Dance", 214240761, 1367975797, 1367975792, 340800, "2018-04-06", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 255, "tech_house", "Latmun", "Get Up", "Latmun & Youniverse", "Get Up", "Get Up - Single", "Techno", 944559211, 1677136791, 1677136790, 391000, "2023-04-07", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 264, "tech_house", "Max Chapman", "Make A Move", "Max Chapman & ThreeSix", "Make a Move", "Make a Move - Single", "Dance", 480681074, 1508451255, 1508451253, 200000, "2020-05-08", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 267, "tech_house", "Max Chapman", "Whisper", "Rag'n'Bone Man, Max Chapman & Mischief", "Whisper", "Whisper - Single", "Dance", 579281370, 1826085227, 1826085226, 201496, "2025-07-25", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 268, "tech_house", "Nic Fanciulli", "Blessed", "Nic Fanciulli & Black Circle", "Blessed", "Blessed - Single", "Dance", 80020595, 1794761804, 1794761803, 210531, "2025-02-21", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 270, "tech_house", "Nic Fanciulli", "I Want You", "Butch & Nic Fanciulli", "I Want You", "I Want You - Single", "Dance", 1522743, 1790431958, 1790431957, 187286, "2023-05-05", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 331, "tech_house", "Steve Lawler", "Audition", "Steve Lawler & Detlef", "Audition", "Audition - Single", "Dance", 78997973, 1710591735, 1710591733, 496608, "2011-11-28", "notExplicit"],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 335, "tech_house", "Steve Lawler", "If Only You Knew", "Steve Lawler & Marco Lys", "If Only You Knew (feat. Joy Farrukh)", "If Only You Knew (feat. Joy Farrukh) - Single", "Dance", 78997973, 1784005444, 1784005443, 167639, "2022-10-21", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 257, "detroit_techno", "Kevin Saunderson", "The Sound", "Tita Lau, Kevin Saunderson & Reese & Santonio", "The Sound", "The Sound - Single", "House", 435723159, 1828196446, 1828196445, 160000, "2025-08-15", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 864, "speedcore", "Kobaryo", "Always TANO*C (Kobaryo's FTИ-Remix)", "REDALiCE & Kobaryo", "Always Tano*C (Kobaryo's FTИ-Remix)", "Tano*C Remixes 3", "Dance", 324887284, 1656434001, 1656433626, 181209, "2014-04-02", "notExplicit"],
  ["data/verified_track_expansion_v6.csv", 351, "twilight_psy", "A-Mush", "Cph4", "A-MUSH & X-Side", "Cph4", "Flesh", "Trance", 278351613, 1525189676, 1525189670, 466759, "2020-08-03", "notExplicit"],
  ["data/verified_track_expansion_v10.csv", 333, "frenchcore", "Le Bask", "Chapter One", "Imperials, Le Bask & D-MAS", "Chapter One", "Prophecy - EP", "Trance", 284403550, 769425745, 769425719, 332667, "2013-12-04", "notExplicit"],
  ["data/festival_2026_2027_recommendations_20260622.csv", 17, "hypnotic_techno", "DVS1", "Black Russian", "DVS1", "Black Russian", "Klockworks 13 - Single", "Dance", 361905459, 1449194956, 1449194955, 391612, "2014-07-15", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 132, "dark_progressive", "Evil Oil Man", "Assimilated", "Freedom Fighters & Evil Oil Man", "Assimilated", "Edge", "Trance", 138223826, 1729858923, 1729858915, 389565, "2017-10-09", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 161, "dark_progressive", "Merkaba", "Moonlight Purpose", "Freedom Fighters & Merkaba", "Moonlight Purpose", "Moonlight Purpose - Single", "Trance", 138223826, 1729862611, 1729862610, 510679, "2020-02-17", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 179, "dark_progressive", "Ryanosaurus", "Dawn 'till Dusk", "Freedom Fighters & Ryanosaurus", "Dawn 'till Dusk", "Era", "Trance", 138223826, 1729864587, 1729864586, 540000, "2020-04-17", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 181, "dark_progressive", "Ryanosaurus", "Million Little Pieces", "Freedom Fighters & Ryanosaurus", "Million Little Pieces", "Rebel", "Trance", 138223826, 1729866945, 1729866939, 486957, "2015-02-23", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 184, "dark_progressive", "Sensient", "Straya", "Freedom Fighters, Mr. Bill & Sensient", "Straya", "Edge", "Trance", 138223826, 1729858917, 1729858915, 594627, "2017-10-09", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 200, "dark_progressive", "Tetrameth", "5Rv's & a Pound of K", "Captain Hook & Tetrameth", "5Rv's & a Pound of K", "Human Design", "Trance", 141585929, 1729246665, 1729246658, 494118, "2011-12-13", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 202, "dark_progressive", "Tetrameth", "The Ever Present Silent Observer", "Captain Hook & Tetrameth", "The Ever Present Silent Observer", "Origin", "Trance", 141585929, 1729424132, 1729424128, 488800, "2018-11-29", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 298, "full_on", "Imaginarium", "Mushrooms", "Imaginarium & Burn in Noise", "Mushrooms", "Mushrooms - Single", "Trance", 1295087482, 6789996498, 6789996497, 423724, "2022-07-20", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 300, "full_on", "Imaginarium", "Sandman", "Relativ & Imaginarium", "Sandman", "Sandman - Single", "Trance", 423538996, 1711156123, 1711156122, 529655, "2023-11-24", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 314, "full_on", "Killerwatts", "We Are Psychedelic", "Avalon, Tristan & Killerwatts", "We Are Psychedelic", "Rise", "Trance", 689872634, 1480362888, 1480362887, 351549, "2019-09-30", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 324, "full_on", "Materia", "FORCE FIELDS", "Materia & Sinerider", "FORCE FIELDS", "Radioactivity Meltdown", "Trance", 192505073, 386934539, 386934474, 480000, "2009-11-01", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 331, "full_on", "Pixel", "Here & There", "Pixel & Astrix", "Here & There", "Here & There - Single", "Trance", 14942167, 1729859270, 1729859268, 460000, "2012-03-20", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 333, "full_on", "Pixel", "Rik's Dik Pix", "GMS, Pixel & Dickster", "Rik's Dik Pix", "Gms and Amigos II", "Trance", 90320502, 1729861930, 1729861926, 423724, "2019-09-02", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 365, "full_on", "Space Cat", "Kreak, Pt. II (Outsiders Remix)", "Space Cat & Kido", "Kreak, Pt. II (Outsiders Remix)", "Kreak, Pt. II (Outsiders Remix) - Single", "Trance", 80015096, 1624314244, 1624314242, 529655, "2022-06-03", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 366, "full_on", "Space Cat", "La La Land", "X-Noize & Space Cat", "La la Land", "La la Land - Single", "Trance", 118047545, 1397426420, 1397426071, 432676, "2018-07-09", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 367, "full_on", "Space Cat", "Logical Imagination", "Space Cat & Volcano", "Logical Imagination", "Nuclear Medicine - Single", "Trance", 80015096, 6785994471, 6785994469, 473662, "2016-05-30", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 369, "full_on", "Space Cat", "Nagata Nasata", "Pixel & Space Cat", "Nagata Nasata", "Nagata Nasata - Single", "Trance", 14942167, 1729858950, 1729858949, 433333, "2018-02-12", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 370, "full_on", "Space Cat", "Noise Are Us", "Pixel, Space Cat & No Spoon", "Noise Are Us", "Noise Are Us - Single", "Trance", 14942167, 1670008768, 1670008767, 332000, "2023-03-17", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 373, "full_on", "Stryker", "Boom Fucking Boom", "Stryker & Talamasca", "Boom Fucking Boom (feat. Lucid)", "Boom Fucking Boom (feat. Lucid) - Single", "Trance", 661953831, 1130838967, 1130838964, 480000, "2016-08-08", "explicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 374, "full_on", "Stryker", "Firecrackers", "GMS & Stryker", "Firecrackers", "Full On", "Trance", 90320502, 1730459260, 1730459253, 412394, "2020-10-19", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 419, "full_on", "Waio", "Take Some Lfo", "Waio & Goa Jonas", "Take Some Lfo", "Namastereo Vibrations - Single", "Trance", 273591101, 1707176687, 1707176686, 420845, "2020-04-13", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 433, "full_on", "Burn In Noise", "Divine Fortune", "Avan7, Burn in Noise & Altruism", "Divine Fortune", "Divine Fortune - Single", "Trance", 1440746099, 1708614870, 1708614865, 441273, "2023-09-27", "explicit"],
  ["data/verified_track_expansion_v7.csv", 440, "full_on", "Dickster", "Astro Funk", "GMS, Dickster & Pixel", "Astro Funk", "Adverse Cambers", "Trance", 90320502, 1560333827, 1560333826, 462170, "2021-04-09", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 441, "full_on", "Dickster", "Gothic As A Brick", "GMS, Dickster & Ajja", "Gothic As a Brick", "Adverse Cambers", "Trance", 90320502, 1560333833, 1560333826, 506301, "2021-04-09", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 442, "full_on", "Dickster", "Midnight in Paradise", "GMS & Dickster", "Midnight in Paradise", "Midnight in Paradise - Single", "Trance", 90320502, 1748139435, 1748139434, 484461, "2024-06-07", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 456, "full_on", "Electric Universe", "Calling for Peace", "Electric Universe & Faders", "Calling for Peace", "Calling for Peace - Single", "Trance", 121506316, 1730660685, 1730660684, 539586, "2022-09-30", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 494, "full_on", "Relativ", "Awakened", "MoRsei & Relativ", "Awakened", "Awakened - Single", "Trance", 1291602421, 1834917844, 1834917843, 536276, "2025-09-26", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 496, "full_on", "Relativ", "Portal", "Relativ & Reversed Logic", "Portal", "Portal - Single", "Trance", 423538996, 1730876648, 1730876646, 453333, "2018-02-05", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 541, "full_on", "Volcano", "Future Dmt", "X-Noize, Volcano & Sonic Species", "Future Dmt", "Future Dmt - Single", "Trance", 118047545, 1730604438, 1730604437, 491831, "2018-02-26", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 542, "full_on", "Volcano", "Psy Experience", "X-Noize, Volcano & Xerox", "Psy Experience", "Psy Experience - Single", "Trance", 118047545, 1187786559, 1187786536, 419155, "2017-01-23", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 237, "full_on", "Braincell", "Kill Bills", "Render, Braincell & Siloka", "Kill Bills", "Perpetual", "Trance", 153600699, 1737756163, 1737756141, 394054, "2024-04-19", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 256, "full_on", "DigiCult", "Rise Again", "Digicult & West Galaxy", "Rise Again", "Rise Again - Single", "Trance", 190941359, 1886167548, 1886167547, 463448, "2026-04-10", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 262, "full_on", "Djantrix", "Exogenesis", "Reversed Logic & Djantrix", "Exogenesis", "Subspace (Compiled by Takttrauma)", "Techno", 1059709229, 1204218582, 1204217605, 370759, "2017-01-16", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 263, "full_on", "Djantrix", "Gate of Freedom", "Djantrix & Lunatica", "Gate of Freedom", "Gate of Freedom - Single", "Trance", 975048085, 1678464582, 1678464581, 473425, "2023-04-21", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 289, "full_on", "Hypnoise", "Noise Casting", "Mental Broadcast & Hypnoise", "Noise Casting", "Noise Casting - Single", "Trance", 296938541, 1853988916, 1853988915, 436965, "2019-12-09", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 291, "full_on", "Hypnoise", "Quadraphonic", "Hypnoise, Hypatia, Lunatica & Zephirus Kane", "Quadraphonic", "Quadraphonic - Single", "Trance", 345014467, 1853940020, 1853940019, 493241, "2021-12-03", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 294, "full_on", "Hypnoise", "Vuela", "Hypnoise & Lunatica", "Vuela", "Vuela - Single", "Trance", 345014467, 1730609300, 1730609299, 440471, "2017-01-09", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 395, "full_on", "U-Recken", "Harmonizer", "U-Recken & Static Movement", "Harmonizer", "Harmonizer - Single", "Trance", 251305407, 1730379380, 1730379165, 452000, "2019-12-02", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 410, "full_on", "Vibe Tribe", "Story of D.M.T", "Vibe Tribe, Spade & Faders", "Story of D.M.T", "Story of D.M.T - Single", "Trance", 41710974, 1730761964, 1730761962, 451267, "2014-04-21", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 425, "full_on", "X-NoiZe", "Other Perspective", "X-Noize & Rexalted", "Other Perspective", "Other Perspective - Single", "Trance", 118047545, 1822212912, 1822212911, 426294, "2025-07-18", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 428, "full_on", "Xerox", "Faith Healers", "Xerox & Sandman", "Faith Healers", "Faith Healers - Single", "Trance", 73556567, 6788762936, 6788762934, 466966, "2020-10-23", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 429, "full_on", "Braincell", "OSCillating", "Melting Point, Earthspace & Braincell", "OSCillating", "Madmen's Quest", "Trance", 261370106, 1818595519, 1818595515, 420822, "2025-06-18", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 437, "full_on", "Deedrah", "A Brief History Of Goa-Trance Transwave", "Talamasca & Deedrah", "A Brief History of Goa-Trance Transwave", "A Brief History of Goa-Trance", "Trance", 67711858, 1231904026, 1231903055, 407324, "2017-06-05", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 443, "full_on", "DigiCult", "One True Calling", "Digicult & West Galaxy", "One True Calling", "One True Calling - Single", "Trance", 190941359, 1842401726, 1842401725, 450207, "2025-10-17", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 444, "full_on", "DigiCult", "Replicant", "Digicult & West Galaxy", "Replicant", "Replicant - Single", "Trance", 190941359, 1783566877, 1783566876, 486621, "2024-12-27", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 445, "full_on", "DigiCult", "Shifted", "Arcana, Digicult, MoRsei & West Galaxy", "Shifted", "Shifted - Single", "Trance", 1061243213, 1871189733, 1871189731, 476690, "2026-02-13", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 447, "full_on", "Djantrix", "Fluorescence", "Spirit Architect & Djantrix", "Fluorescence", "Liberation - Single", "Trance", 488906678, 1001320184, 1001320181, 460138, "2015-04-01", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 448, "full_on", "Djantrix", "Synthetic Memories", "Djantrix & Spirit Architect", "Synthetic Memories", "Synthetic Memories - Single", "Trance", 975048085, 1730878363, 1730878362, 436966, "2018-07-16", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 452, "full_on", "Earthspace", "1st Drop", "Earthspace & Labirinto", "1st Drop", "Sandoz Laboratories - Single", "Trance", 427251932, 1730365310, 1730365309, 497194, "2014-10-01", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 467, "full_on", "Hypnoise", "Krkele", "Hypnoise & Makida", "Krkele", "Krkele - Single", "Trance", 345014467, 1521512450, 1521512447, 446033, "2020-07-13", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 479, "full_on", "Laughing Buddha", "Brave New World", "Laughing Buddha & Space Tribe", "Brave New World", "Brave New World - Single", "Trance", 90172576, 1090796995, 1090796994, 438621, "2016-04-11", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 551, "full_on", "Xerox", "Heavy Sheet", "Avalon, Xerox & Illumination", "Heavy Sheet", "Stash Bag, Vol. 6", "Trance", 689872634, 1332720690, 1332720682, 365874, "2018-02-09", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 552, "full_on", "Xerox", "The Invisibles", "Xerox & Volcano On Mars", "The Invisibles", "The Invisibles - Single", "Trance", 73556567, 1730609999, 1730609998, 437260, "2019-02-04", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 99, "forest_psy", "Ajja", "Crunch Bunny", "Mekkanikka & Ajja", "Crunch Bunny", "Crunch Bunny - Single", "Trance", 120994307, 1730450894, 1730450893, 481644, "2019-05-06", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 101, "forest_psy", "Ajja", "Quantum Tat Sat", "Oxyflux & Ajja", "Quantum Tat Sat", "Quantum Tat Sat - Single", "Dance", 1152350837, 1846209823, 1846209822, 444082, "2025-11-10", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 103, "forest_psy", "Ajja", "The Universe Cares", "Undefined Behavior, Burn in Noise & Ajja", "The Universe Cares", "Chaos Engine", "Trance", 1681819986, 1893907872, 1893907871, 489931, "2026-05-22", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 310, "forest_psy", "Ajja", "Lysurgical Precision", "Jumpstreet & Ajja", "Lysurgical Precision", "Surreal Symphony", "Trance", 958661153, 1843161606, 1843161603, 512432, "2025-04-15", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 311, "forest_psy", "Ajja", "Mckenna Style", "Undefined Behavior, Burn in Noise & Ajja", "Mckenna Style", "Chaos Engine", "Trance", 1681819986, 1893907873, 1893907871, 512877, "2026-05-22", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 312, "forest_psy", "Ajja", "Sampling Privileges", "Undefined Behavior, Burn in Noise & Ajja", "Sampling Privileges", "Chaos Engine", "Trance", 1681819986, 1893907874, 1893907871, 509793, "2026-05-22", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 96, "forest_psy", "Aardvarkk", "Probability Space", "Tristan & Aardvarkk", "Probability Space", "Probability Space - Single", "Trance", 347950071, 1073513595, 1073513499, 488078, "2016-02-15", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 120, "forest_psy", "Flipknot", "And off We Go (152 Bpm)", "Flipknot & AJ Psybaba", "And off We Go (152 Bpm)", "Modular Tea Party - EP", "Trance", 296926111, 1563045054, 1563045051, 471236, "2019-05-24", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 130, "forest_psy", "Jangaramongara", "ZTON VIRUS", "Lulio & Jangaramongara", "ZTON VIRUS", "Kaiju Computer Attack - Single", "Trance", 1507182593, 1773998928, 1773998927, 440250, "2024-10-18", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 140, "forest_psy", "Mubali", "Apocalypsis (146 Bpm)", "Ectogasmics & Mubali", "Apocalypsis (146 Bpm)", "Bubble Universe (Compiled by Emiel & Giuseppe)", "Trance", 335689355, 1563046296, 1563046085, 495929, "2019-04-05", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 144, "forest_psy", "Mubali", "Noctali", "Noctilus & Mubali", "Noctali", "Parvati Records Forest Tales (Season One) - Single", "Trance", 807384104, 1563034473, 1563034470, 504000, "2016-09-20", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 157, "forest_psy", "Pantomiman", "Bloody Feet", "Jumpstreet & Pantomiman", "Bloody Feet", "Bloody Feet - Single", "Trance", 958661153, 1843160620, 1843160619, 374069, "2025-01-10", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 167, "forest_psy", "Traxon", "Message To Space", "Atropp, Lulio & Traxon", "Message to Space", "Message to Space - Single", "Trance", 436299435, 1503499045, 1503499044, 444510, "2020-03-24", "notExplicit"],
  ["data/catalog_playable_depth_v16_20260622.csv", 177, "forest_psy", "Trold", "Synchronized F.L.E.I.N.", "NoizeBug & Trold", "Synchronized F.L.E.I.N.", "Illusorium", "Trance", 840189730, 1482677876, 1482677409, 558676, "2019-09-20", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 334, "forest_psy", "Dsompa", "E Allora", "Fungus Funk, Ingrained Instincts, Kabayun, Dsompa & Dripdrop", "E Allora", "Psychedelic Minds", "Trance", 153653460, 1318381577, 1318380688, 496030, "2017-12-19", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 335, "forest_psy", "Dsompa", "E Allora (Endeavour remix)", "Ingrained Instincts, Fungus Funk, Kabayun, Drip Drop & Dsompa", "E Allora (Endeavour remix)", "Prismatic Oscillations", "Trance", 955170828, 1843689660, 1843689053, 437838, "2025-10-23", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 336, "forest_psy", "Dsompa", "Vega Sector", "Kabayun & Dsompa", "Vega Sector", "Ironic Cultures", "Trance", 330395634, 1059560953, 1059559269, 413514, "2015-12-01", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 340, "forest_psy", "Farebi Jalebi", "Everyday Chemistry", "Orestis & Farebi Jalebi", "Everyday Chemistry", "Orestis & Friends: Group Therapy", "Trance", 274231344, 1077388819, 1077388329, 416780, "2016-01-29", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 358, "forest_psy", "Jangaramongara", "BRAZILIAN MAGENTA", "Lulio & Jangaramongara", "BRAZILIAN MAGENTA", "Kaiju Computer Attack - Single", "Trance", 1507182593, 1773999199, 1773998927, 503566, "2024-10-18", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 366, "forest_psy", "Kabayun", "Future Kids (148 Bpm)", "Fungus Funk, Kabayun & Ingrained Instincts", "Future Kids (148 Bpm)", "Bubble Universe (Compiled by Emiel & Giuseppe)", "Trance", 153653460, 1563046304, 1563046085, 442454, "2019-04-05", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 367, "forest_psy", "Krapul", "Conductor of Magic", "Daksinamurti & Krapul", "Conductor of Magic", "Galactic Beads", "Trance", 580434383, 1791787446, 1791787437, 488017, "2025-02-01", "notExplicit"],
  ["data/verified_track_expansion_v7.csv", 400, "forest_psy", "Southwild", "They're After Us", "Cosinus & Southwild", "They're After Us", "Rites of Passage", "Trance", 1000937802, 1672037685, 1672037428, 441541, "2023-02-28", "notExplicit"]
]) {
  const k = key({ style, artist, song });
  if (explicit !== undefined) assert.ok(['explicit', 'notExplicit', 'cleaned'].includes(explicit));
  assert.ok(!byRow.has(k), 'Duplicate credit review');
  byRow.set(k, { csv, csvLine, artistName, trackName, collectionName, primaryGenreName,
    artistId, trackId, collectionId, trackTimeMillis, day, explicit });
}

function sourceFor(row, ref) {
  if (row.recording_id || !(Number(row.duration_sec) > 0) ||
      [row.album_title, row.release_title].some(s => s && norm(s) !== norm(row.label))) return null;
  if (!csvFiles.has(ref.csv)) {
    const lines = readFileSync(new URL('../' + ref.csv, import.meta.url), 'utf8').split(/\r?\n/);
    csvFiles.set(ref.csv, { fields: parseLine(lines[0].replace(/^\ufeff/, '')), lines });
  }
  const { fields, lines } = csvFiles.get(ref.csv);
  const values = parseLine(lines[ref.csvLine - 1] || '');
  if (values.length !== fields.length) return null;
  const original = Object.fromEntries(fields.map((name, i) => [name, values[i]]));
  if (['style', 'artist', 'song', 'source', 'label', 'release_date', 'preview_url',
    'bandcamp_track_id', 'deezer_track_id'].some(field =>
    String(row[field] || '') !== String(original[field] || '')) ||
    Number(original.duration_sec) !== Number(row.duration_sec)) return null;
  if (original.bandcamp_track_id) {
    const date = Date.parse(original.release_date);
    if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== ref.day ||
        original.source !== 'electronic_artist_diversity_v24_20261105' ||
        !/^https:\/\/[\w-]+\.bandcamp\.com\/track\/[\w-]+$/.test(original.bandcamp_track_url) ||
        !['recording_identity_verified', 'publisher_genre_verified', 'official_bandcamp_player']
          .every(tag => original.source_tags.split(';').includes(tag)) ||
        ['source_url', 'bandcamp_track_url', 'genre_evidence_url', 'source_tags', 'confidence']
          .some(field => original[field] !== row[field])) return null;
    const slug = norm(ref.collectionName.replace(/ - (Single|EP)$/i, ''))
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!slug || new URL(original.genre_evidence_url).pathname !== '/album/' + slug) return null;
    return { bandcampTrackId: original.bandcamp_track_id, release: original.genre_evidence_url };
  }
  if (!/^https:\/\/cdnt-preview\.dzcdn\.net\//.test(original.preview_url) ||
      !original.label || (original.release_date && original.release_date !== ref.day)) return null;
  // The exact day is mandatory in early exports and curated Cosmic Crew rows.
  if (/^(verified_deezer_expansion_v[56]|cosmic_crew_2026_research)$/.test(original.source) &&
      (original.release_date !== ref.day || ref.day.endsWith('-01-01'))) return null;
  const base = ref.collectionName.replace(/ - (EP|Single)$/i, '');
  if (release(base) !== release(original.label)) {
    const guest = base.match(credit)?.[0];
    if (!guest || !norm(ref.trackName).includes(norm(guest)) ||
        release(base.replace(credit, '')) !== release(original.label)) return null;
  }
  return { release: original.label };
}

// Only for the exact reviewed pairs above. Never remove remix or version text.
const credit = /[(\[]feat\. [^()[\]]+[)\]]/i;
const release = s => norm(s).replace(/\s*[-,():/\[\]#]\s*/g, ' ').trim().replace(/\s+/g, ' ');
const albumKey = name => release(name.replace(/ - (EP|Single)$/i, '').replace(credit, ''));
const artistForms = new Map([
  ['Patife', 'DJ Patife'], ['Mad Dog', 'DJ Mad Dog'], ['Robin S', 'Robin S.'],
  ['PFM', 'P.F.M.'], ["Raison d'etre", "Raison d'Être"],
  ['Ben Bohmer', 'Ben Böhmer'], ['Patrice Baumel', 'Patrice Bäumel']
]);
const delimiter = '(?:, | & | feat\\. | featuring | x | with | vs\\.? )';
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function sourceCredit(row) {
  // Compound names such as Jude & Frank must appear as one intact credit.
  const names = [row.artist, artistForms.get(row.artist)].filter(Boolean).map(s => escape(norm(s)));
  return new RegExp('(?:^|' + delimiter + ')(?:' + names.join('|') + ')(?=$|' + delimiter + ')');
}

function evidence(row, ref, artistUrl) {
  const origin = sourceFor(row, ref);
  const deltaMs = Math.abs(Number(row.duration_sec) * 1000 - ref.trackTimeMillis);
  if (!origin || !(deltaMs <= 1000) || !sourceCredit(row).test(norm(ref.artistName))) return null;
  return {
    source: row.source, csv: ref.csv, csvLine: ref.csvLine, ...origin,
    primaryArtist: row.artist, fullCredit: ref.artistName, fullTitle: ref.trackName,
    artistId: String(ref.artistId), artistUrl, appleAlbum: ref.collectionName,
    collectionId: String(ref.collectionId), genre: ref.primaryGenreName,
    day: ref.day, deltaMs, crossProviderEquivalence: false
  };
}

function identity(ref, t) {
  return ['artistName', 'trackName', 'collectionName', 'primaryGenreName', 'trackTimeMillis']
    .every(k => t[k] === ref[k]) && ['artistId', 'trackId', 'collectionId']
    .every(k => String(t[k]) === String(ref[k])) && t.releaseDate?.slice(0, 10) === ref.day &&
    trackShape(t) && new URL(t.trackViewUrl).pathname.replace(/\/$/, '').endsWith('/' + ref.collectionId);
}

export function selectReviewedCredit(index, row) {
  const ref = byRow.get(key(row));
  if (!ref || index.conflicts.has(String(ref.trackId))) return null;
  const artist = sourceCredit(row);
  const titles = [norm(row.song), norm(ref.trackName)];
  const bucket = Math.round(Number(row.duration_sec) / 5);
  const pool = (index.durations.get(bucket) || []).filter(t => {
    if (Math.abs(t.trackTimeMillis - Number(row.duration_sec) * 1000) > 2100 ||
        !artist.test(norm(t.artistName))) return false;
    return titles.includes(norm(t.trackName)) ||
      (!credit.test(row.song) && titles.includes(norm(t.trackName.replace(credit, ''))));
  });
  // Only for rows with a reviewed explicitness value. An alternate compilation
  // cannot displace the documented source album. Conflicting versions, complete
  // credits or ambiguous IDs on the same release still disqualify a track.
  if (ref.explicit && pool.some(t => !t.collectionName || t.trackExplicitness !== ref.explicit ||
      t.artistId !== ref.artistId || norm(t.artistName) !== norm(ref.artistName) ||
      norm(t.trackName) !== norm(ref.trackName) || !trackShape(t) ||
      index.conflicts.has(String(t.trackId)) || Math.abs(t.trackTimeMillis - ref.trackTimeMillis) > 1000)) return null;
  const editions = ref.explicit
    ? pool.filter(t => albumKey(t.collectionName) === albumKey(ref.collectionName))
    : pool;
  const track = editions[0];
  if (!track || !editions.every(t => identity(ref, t) && t.trackViewUrl === track.trackViewUrl &&
      t.artistViewUrl === track.artistViewUrl && t.previewUrl === track.previewUrl &&
      t.artworkUrl100 === track.artworkUrl100 && t.trackExplicitness === track.trackExplicitness)) return null;
  const proof = evidence(row, ref, track.artistViewUrl);
  if (!proof) return null;
  const result = selectRecoveryCandidate({ ...row, artist: ref.artistName, song: ref.trackName }, editions);
  return result.candidate ? { ...result, selection, evidence: proof } : null;
}

export function validateReviewedCredit(row, binding) {
  const ref = byRow.get(key(row));
  const { proof } = binding;
  assert.ok(ref && proof.selection === selection && proof.collaboration && !proof.edition && !proof.copies);
  const expected = evidence(row, ref, proof.collaboration.artistUrl);
  assert.ok(expected, 'Missing reviewed source or complete credit');
  assert.deepEqual(proof.collaboration, expected);
  assert.ok(identity(ref, {
    artistName: proof.artist, trackName: proof.song, artistId: binding.artistId, trackId: binding.id,
    trackTimeMillis: Math.round(binding.durationSeconds * 1000), primaryGenreName: binding.genre,
    collectionId: expected.collectionId, collectionName: expected.appleAlbum, releaseDate: expected.day,
    trackViewUrl: binding.recordingUrl, artistViewUrl: expected.artistUrl,
    previewUrl: binding.previewUrl, artworkUrl100: binding.artwork
  }), 'Reviewed Apple credit or edition changed');
  return true;
}
