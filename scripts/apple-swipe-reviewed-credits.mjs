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
// release, genre, artist ID, track ID, collection ID, duration (ms), release day.
for (const [csv, csvLine, style, artist, song, artistName, trackName, collectionName,
  primaryGenreName, artistId, trackId, collectionId, trackTimeMillis, day] of [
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
  ["data/catalog_playable_focus_club_v17_20260622.csv", 73, "house", "Crystal Waters", "Pride (In The Name Of Love)", "Crystal Waters, ZEE MACHINE & Dave Audé", "Pride (In the Name of Love) (feat. Andy Bell, Plumb, Sarah Potenza, Wyn Starks & Greg Gould)", "Pride (In the Name of Love) (feat. Andy Bell, Plumb, Sarah Potenza, Wyn Starks & Greg Gould) - Single", "Dance", 248109, 1746841294, 1746841293, 232130, "2024-05-29"]
]) {
  const k = key({ style, artist, song });
  assert.ok(!byRow.has(k), 'Duplicate credit review');
  byRow.set(k, { csv, csvLine, artistName, trackName, collectionName, primaryGenreName,
    artistId, trackId, collectionId, trackTimeMillis, day });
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
  const track = pool[0];
  if (!track || !pool.every(t => identity(ref, t) && t.trackViewUrl === track.trackViewUrl &&
      t.artistViewUrl === track.artistViewUrl && t.previewUrl === track.previewUrl &&
      t.artworkUrl100 === track.artworkUrl100 && t.trackExplicitness === track.trackExplicitness)) return null;
  const proof = evidence(row, ref, track.artistViewUrl);
  if (!proof) return null;
  const result = selectRecoveryCandidate({ ...row, artist: ref.artistName, song: ref.trackName }, pool);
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
