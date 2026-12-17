// Reviewed exact Apple releases among compilations. Never infer an album
// from arbitrary row.label values: the V15 fallback labels were checked
// individually against generate-electronic-subgenre-expansion-v15.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { norm, parseLine, trackMetadataShape, trackShape } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const selection = 'reviewed_specific_release';
const key = row => JSON.stringify([row.style, row.artist, row.song]);
const byKey = new Map();
const files = new Map();
const v15 = 'data/electronic_subgenre_expansion_v15_20260621.csv';
const v5 = 'data/verified_track_expansion_v5.csv';
const bridge = 'data/uk_garage_mattik_bridge_v1_20260704.csv';
for (const [csv, csvLine, trackId, artistId, collectionId, release, genre, day, ms, explicit, trackNumber, trackCount, discNumber, discCount, alternatives, details] of [
  ["data/verified_track_expansion_v7.csv", 220, 1439727202, 166678876, 1439727200, "Baphomet Engine", "Trance", "2006-04-02", 439560, "notExplicit", 2, 9, 1, 1, [1716352402]],
  ["data/verified_track_expansion_v10.csv", 513, 1547966527, 1506740265, 1547966526, "Alice - Single", "Techno", "2021-01-15", 418000, "notExplicit", 1, 1, 1, 1, [1742004524, 1542989026, 1742002395]],
  ["data/verified_track_expansion_v10.csv", 515, 1506740269, 1506740265, 1506740263, "Born To Be Slytherin - EP", "Techno", "2020-04-24", 371290, "notExplicit", 2, 4, 1, 1, [1741992996]],
  ["data/verified_track_expansion_v10.csv", 516, 1506740270, 1506740265, 1506740263, "Born To Be Slytherin - EP", "Techno", "2020-04-24", 347225, "notExplicit", 3, 4, 1, 1, [1741993219]],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 257, 1560519341, 944559211, 1560519340, "Please Stop - Single", "House", "2017-06-09", 421943, "notExplicit", 1, 3, 1, 1, [1359898007]],
  ["data/verified_track_expansion_v8.csv", 107, 1571484671, 4870521, 1571484155, "Biokinetics", "Techno", "1996-01-01", 320347, "notExplicit", 3, 8, 1, 1, [496491082]],
  ["data/verified_track_expansion_v10.csv", 327, 1760560685, 284737648, 1760560672, "Invasion", "Dance", "2017-02-08", 242526, "notExplicit", 13, 15, 1, 1, [1199478385]],
  ["data/verified_track_expansion_v8.csv", 744, 472796492, 313962807, 472796408, "Right Back to You - Single", "Dance", "2011-10-11", 261200, "notExplicit", 1, 1, 1, 1, [474476067]],
  ["data/catalog_playable_depth_v16_20260622.csv", 418, 1554060141, 273591101, 1554060138, "Planetarium - Single", "Trance", "2021-02-19", 418000, "notExplicit", 1, 1, 1, 1, [6840146283]],
  [v15, 226, 978477609, 16509807, 978477083, "Freedom - EP", "Electronic", "2015-03-18", 362683, "notExplicit"],
  [v15, 175, 1649005919, 268115002, 1649005918, "Heute Nacht - Single", "Techno", "2022-10-14", 204444, "notExplicit"],
  [bridge, 22, 1658771254, 1129806758, 1658771019, "So U Kno - Single", "Electronic", "2021-06-16", 343506, "notExplicit"],
  [v15, 372, 601136935, 526199085, 601136812, "Harlem Shake - Single", "Dance", "2012-05-22", 196664, "notExplicit"],
  [v5, 828, 1619262807, 167622885, 1619262803, "Dubby (feat. DJ Rashad & Danny Brown) - Single", "Dance", "2015-08-19", 268085, "notExplicit"],
  [v15, 561, 1112610715, 350121467, 1112610635, "Meraki", "Dance", "2014-03-21", 373067, "notExplicit"],
  [v15, 672, 1579842635, 954381329, 1579842626, "Microdosing - Single", "Dance", "2021-09-22", 238168, "explicit"],
  [v15, 788, 1642148378, 1498625105, 1642148114, "In Memory of Mille Plateaux, Vol. 3", "Electronic", "2002-05-14", 539213, "notExplicit"],
  [v15, 894, 1445836133, 252131157, 1445836131, "Someday - Single", "Dance", "1989-11-14", 437299, "notExplicit"],
  [v15, 1061, 1283409472, 111544402, 1283409011, "Gas Mask / Bacteria - Single", "Dance", "1999-05-01", 407467, "notExplicit"],
  [bridge, 9, 1722674462, 1518613324, 1722674459, "Mr. Sandman - Single", "Garage", "2024-01-26", 145455, "notExplicit"],
  // Reviewed Apple pages for a documented album or single. A catalog slot and
  // its competing IDs are pinned per source row, never inferred from a title.
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 97, 1698287946, 41369321, 1698286508, "The Best of Rod Lee From K-Swift's 1st 4 CDs", "Electronic", "2010-10-18", 130973, "notExplicit", 24, 30, 1, 1, [399223038]],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 903, 1880811688, 59504818, 1880811313, "Trying Times", "Alternative", "2026-03-13", 273805, "notExplicit", 4, 13, 1, 1, [1862353792]],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 912, 6776192599, 307909766, 6776192356, "Monroe - Single", "Techno", "2026-06-17", 281028, "notExplicit", 1, 1, 1, 1, [6773788274, 6789645698, 6789651031]],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 195, 1373268657, 459440652, 1373268486, "The Dead Symphonic - EP", "Electronic", "2012-09-03", 316209, "notExplicit", 1, 6, 1, 1, [632677869, 632796177, 749800870, 1600817449, 1817695732]],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 188, 1373366774, 459440652, 1373365107, "Reanimated - EP", "Electronic", "2013-09-09", 292500, "notExplicit", 4, 4, 1, 1, [1517655252]],
  ["data/electronic_subgenre_expansion_v15_20260621.csv", 730, 1532863538, 1453200399, 1532863287, "Killer - Single", "Dance", "2020-10-02", 201050, "notExplicit", 1, 1, 1, 1, [1532863517, 1541873187]],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 306, 413101025, 14674512, 413101015, "Northern Light", "Electronic", "2002-09-26", 302040, "notExplicit", 3, 11, 1, 1, [298212704]],
  ["data/low_coverage_subgenre_expansion_v21_20260820.csv", 307, 457379312, 14674512, 457379310, "Northern Light", "Electronic", "2002-09-26", 295587, "notExplicit", 2, 11, 1, 1, [298212686, 413101023]],
  ["data/verified_track_expansion_v6.csv", 277, 6827420320, 173059208, 6827420319, "Sujeito de Sorte - Single", "Trance", "2024-07-26", 255000, "notExplicit", 1, 1, 1, 1, [1757852209]],
  ["data/verified_track_expansion_v5.csv", 940, 1728721639, 526152, 1728721306, "The Ineffable Truth", "Electronic", "2018-10-26", 193867, "notExplicit", 3, 11, 1, 1, [1438815669]],
  ["data/verified_track_expansion_v6.csv", 128, 6802374072, 386592068, 6802374069, "Drophead (feat. Divine) - Single", "Electronic", "2018-07-23", 213130, "notExplicit", 1, 1, 1, 1, [1417076034]],
  ["data/verified_track_expansion_v10.csv", 504, 1534773667, 1037600645, 1534773379, "The Bitter Boys Club - EP", "Dance", "2020-10-26", 319305, "notExplicit", 1, 4, 1, 1, [1534763943]],
  ["data/verified_track_expansion_v6.csv", 163, 1760560678, 284737648, 1760560672, "Invasion", "Dance", "2017-02-08", 222316, "notExplicit", 6, 15, 1, 1, [1199478355]],
  ["data/verified_track_expansion_v6.csv", 242, 979900239, 574798082, 979899722, "The Speck of the Future - EP", "Techno", "2012-10-19", 382758, "notExplicit", 2, 4, 1, 1, [574798086]],
  ["data/verified_track_expansion_v9.csv", 499, 1427686345, 26115557, 1427685849, "Blacklight Moments", "Trance", "2013-05-28", 466573, "notExplicit", 5, 10, 1, 1, [656539380]],
  ["data/verified_track_expansion_v5.csv", 153, 1427728644, 27774670, 1427728641, "Amphibians On Spacedock", "Trance", "2014-09-17", 497920, "notExplicit", 3, 9, 1, 1, [920359027]],
  ["data/verified_track_expansion_v8.csv", 328, 1427679003, 350350946, 1427678988, "Back to Space", "Trance", "2011-05-12", 511987, "notExplicit", 4, 9, 1, 1, [438711426]],
  ["data/verified_track_expansion_v8.csv", 342, 1427671690, 396751937, 1427671663, "Beyond Duality", "Trance", "2016-11-01", 591533, "notExplicit", 1, 8, 1, 1, [1158816367]],
  ["data/verified_track_expansion_v5.csv", 151, 1427728643, 27774670, 1427728641, "Amphibians On Spacedock", "Trance", "2014-09-17", 463427, "notExplicit", 2, 9, 1, 1, [920359025]],
  ["data/verified_track_expansion_v5.csv", 150, 1427728642, 27774670, 1427728641, "Amphibians On Spacedock", "Trance", "2014-09-17", 487467, "notExplicit", 1, 9, 1, 1, [920359024]],
  ["data/verified_track_expansion_v5.csv", 147, 1427728650, 27774670, 1427728641, "Amphibians On Spacedock", "Trance", "2014-09-17", 446760, "notExplicit", 9, 9, 1, 1, [920359051]],
  ["data/verified_track_expansion_v8.csv", 381, 1427686352, 419878056, 1427685849, "Blacklight Moments", "Trance", "2013-05-28", 497840, "notExplicit", 9, 10, 1, 1, [656539387]],
  ["data/verified_track_expansion_v8.csv", 764, 1859418653, 271770392, 1859418465, "Join Us", "Electronic", "2013-05-16", 371857, "notExplicit", 8, 10, 1, 1, [1064075942]],
  ["data/verified_track_expansion_v7.csv", 43, 1790530052, 1298273067, 1790530039, "Music for Nine Post Cards", "New Age", "1982-01-01", 392320, "notExplicit", 4, 9, 1, 1, [1773946862]],
  ["data/verified_track_expansion_v7.csv", 45, 1790530296, 1298273067, 1790530039, "Music for Nine Post Cards", "New Age", "1982-01-01", 285773, "notExplicit", 8, 9, 1, 1, [1773946932]],
  ["data/verified_track_expansion_v10.csv", 468, 1822909448, 1330002949, 1822909445, "Golden Pills - EP", "Electronic", "2023-09-15", 242320, "notExplicit", 2, 4, 1, 1, [1700454888]],
  ["data/verified_track_expansion_v10.csv", 561, 1699410718, 161287333, 1699410714, "Resurrection of Rave - EP", "Hardcore", "2023-08-11", 254004, "notExplicit", 2, 4, 1, 1, [1699409219]],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 197, 1679530942, 1037517622, 1679530785, "The Reset", "Electronic", "2022-11-04", 268804, "notExplicit", 6, 11, 1, 1, [1650291257]],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 321, 1665167582, 758408397, 1665167581, "Rock Da House - Single", "Dance", "2019-07-19", 198571, "notExplicit", 1, 1, 1, 1, [1470133608]],
  ["data/catalog_playable_depth_v16_20260622.csv", 247, 6780685846, 90321205, 6780685843, "Body & Soul", "Trance", "2003-11-01", 522253, "notExplicit", 3, 9, 1, 1, [122227907]],
  ["data/verified_track_expansion_v7.csv", 453, 1449467794, 427251932, 1449467793, "Freaking Out - Single", "Trance", "2019-01-28", 417959, "notExplicit", 1, 1, 1, 1, [1449460083]],
  ["data/verified_track_expansion_v9.csv", 173, 665641682, 205871699, 665641671, "Tumult", "Trance", "2005-10-01", 397667, "notExplicit", 7, 9, 1, 1, [205872279]],
  ["data/verified_track_expansion_v7.csv", 325, 665641680, 205871699, 665641671, "Tumult", "Trance", "2005-10-01", 651000, "notExplicit", 5, 9, 1, 1, [205872247]],
  ["data/verified_track_expansion_v7.csv", 326, 665641681, 205871699, 665641671, "Tumult", "Trance", "2005-10-01", 598747, "notExplicit", 6, 9, 1, 1, [205872263]],
  ["data/verified_track_expansion_v7.csv", 360, 1207922713, 545909111, 1207922492, "Supremely Weird", "Trance", "2017-02-06", 454053, "notExplicit", 2, 9, 1, 1, [1203020026]],
  ["data/verified_track_expansion_v7.csv", 407, 1207922722, 516248640, 1207922492, "Supremely Weird", "Trance", "2017-02-26", 514560, "notExplicit", 7, 9, 1, 1, [1203020031]],
  ["data/verified_track_expansion_v5.csv", 380, 1698766776, 966450646, 1698766763, "ROOM202 dlux", "Hip-Hop/Rap", "2023-01-27", 218681, "notExplicit", 5, 8, 1, 1, [1663929821], {"albumDate": "2023-08-18", "albumUrl": "https://music.apple.com/us/album/room202-dlux/1698766763?uo=4"}],
  ["data/verified_track_expansion_v6.csv", 25, 1577993539, 514998571, 1577993350, "Acts of Worship", "Punk", "2021-04-02", 224000, "notExplicit", 2, 10, 1, 1, [1557987908], {"albumDate": "2021-10-01", "albumUrl": "https://music.apple.com/us/album/acts-of-worship/1577993350?uo=4"}],
  ["data/verified_track_expansion_v6.csv", 28, 1611199804, 514998571, 1611199798, "Post Traumatic Love - Single", "Punk", "2012-04-01", 200000, "notExplicit", 1, 1, 1, 1, [1618509537], {"albumDate": "2022-02-25", "albumUrl": "https://music.apple.com/us/album/post-traumatic-love-single/1611199798?uo=4"}],
  ["data/verified_track_expansion_v6.csv", 26, 1577994049, 514998571, 1577993350, "Acts of Worship", "Punk", "2021-02-12", 220750, "notExplicit", 8, 10, 1, 1, [1549302856], {"albumDate": "2021-10-01", "albumUrl": "https://music.apple.com/us/album/acts-of-worship/1577993350?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 927, 1483485573, 269399600, 1483485572, "Drone Warfare - EP", "Jungle/Drum'n'bass", "2017-11-21", 145018, "notExplicit", 1, 4, 1, 1, [1482820339], {"albumDate": "2017-11-28", "albumUrl": "https://music.apple.com/us/album/drone-warfare-ep/1483485572?uo=4"}],
  ["data/verified_track_expansion_v9.csv", 467, 438711283, 350350946, 438711163, "Back To Space", "Electronic", "2011-05-12", 558347, "notExplicit", 1, 9, 1, 1, [1427678999], {"albumDate": "2011-05-15", "albumUrl": "https://music.apple.com/us/album/back-to-space/438711163?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 781, 1743474449, 592742957, 1743473942, "Death Don't Always Taste Good", "House", "2018-03-23", 247914, "notExplicit", 4, 12, 1, 1, [1743471518], {"albumDate": "2018-05-11", "albumUrl": "https://music.apple.com/us/album/death-dont-always-taste-good/1743473942?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 368, 1457382876, 1286774632, 1457382874, "Manasarovar - Single", "Dance", "2019-03-07", 503802, "notExplicit", 1, 3, 1, 1, [1470545141, 1486567521, 1678564673], {"albumDate": "2019-03-14", "albumUrl": "https://music.apple.com/us/album/manasarovar-single/1457382874?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 375, 1678563993, 1286774632, 1678563977, "Neunivai - Single", "Electronic", "2021-04-21", 426000, "notExplicit", 2, 2, 1, 1, [1878076056], {"albumDate": "2021-04-22", "albumUrl": "https://music.apple.com/us/album/neunivai-single/1678563977?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 367, 1678563986, 1286774632, 1678563977, "Neunivai - Single", "Electronic", "2021-04-21", 438534, "notExplicit", 1, 2, 1, 1, [1878076055], {"albumDate": "2021-04-22", "albumUrl": "https://music.apple.com/us/album/neunivai-single/1678563977?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 370, 1495666549, 1286774632, 1495666547, "The Great Escape / Elemental - Single", "Electronic", "2020-01-01", 539016, "notExplicit", 1, 2, 1, 1, [1541593635], {"albumDate": "2020-02-24", "albumUrl": "https://music.apple.com/us/album/the-great-escape-elemental-single/1495666547?uo=4"}],
  ["data/verified_track_expansion_v6.csv", 347, 1721054091, 1022460442, 1721053594, "Careful", "Ambient", "2019-01-23", 335232, "notExplicit", 4, 10, 1, 1, [1721070784], {"albumDate": "2019-02-01", "albumUrl": "https://music.apple.com/us/album/careful/1721053594?uo=4"}],
  ["data/verified_track_expansion_v8.csv", 20, 1046232580, 40773837, 1046232579, "Broken", "Electronic", "2002-08-19", 273027, "notExplicit", 1, 14, 1, 1, [724087173]],
  ["data/verified_track_expansion_v8.csv", 22, 1046232589, 40773837, 1046232579, "Broken", "Electronic", "2002-08-19", 222400, "notExplicit", 10, 14, 1, 1, [724087527]],
  ["data/verified_track_expansion_v7.csv", 430, 1070496716, 173129864, 1070496383, "Brother Moon Sister Sun - Best Of 2015", "Techno", "2015-01-16", 440592, "notExplicit", 17, 20, 1, 1, [1033817874]],
  ["data/verified_track_expansion_v5.csv", 157, 476515897, 27774670, 476515280, "Planet Riders - Compiled by DJ Chakras & Kanc Cover", "Dance", "2011-07-29", 458133, "notExplicit", 3, 9, 1, 1, [449027343], {"otherMs": {"449027343": 458013}}],
  ["data/verified_track_expansion_v8.csv", 762, 1859418655, 271770392, 1859418465, "Join Us", "Electronic", "2013-05-16", 358607, "notExplicit", 10, 10, 1, 1, [1064076342]],
  ["data/catalog_playable_focus_club_v17_20260622.csv", 345, 1836148823, 1478668501, 1836148822, "I Was Made for Lovin' You - Single", "Dance", "2025-05-30", 181432, "notExplicit", 1, 1, 1, 1, [1812730253]],
  ["data/verified_track_expansion_v6.csv", 34, 679487177, 3432062, 679486982, "Tangent 2002: Disco Nouveau", "Electronic", "2002-03-15", 283920, "notExplicit", 2, 14, 1, 1, [1664528641], {"otherMs": {"1664528641": 284019}, "albumDate": "2002-04-02", "albumUrl": "https://music.apple.com/us/album/tangent-2002-disco-nouveau/679486982?uo=4", "collectionArtistId": 4035426, "collectionArtistName": "Various Artists"}],
  ["data/verified_track_expansion_v5.csv", 585, 1485240362, 288242555, 1485240360, "UKF10 - Ten Years of UKF", "Dance", "2019-02-08", 317105, "notExplicit", 1, 37, 1, 1, [1450586136], {"albumDate": "2019-11-29", "albumUrl": "https://music.apple.com/us/album/ukf10-ten-years-of-ukf/1485240360?uo=4", "collectionArtistId": 4035426, "collectionArtistName": "Various Artists"}],
  ["data/verified_track_expansion_v5.csv", 664, 1205884939, 307088464, 1205884116, "Jump up Injection, Vol. 29", "Jungle/Drum'n'bass", "2017-01-09", 263329, "notExplicit", 11, 14, 1, 1, [1182428826], {"albumDate": "2017-04-10", "albumUrl": "https://music.apple.com/us/album/jump-up-injection-vol-29/1205884116?uo=4", "collectionArtistId": 331122, "collectionArtistName": "Various Artists"}],
  ["data/verified_track_expansion_v5.csv", 631, 1598481104, 440423186, 1598480612, "Ensuing Cataclysm", "Electronic", "2021-07-09", 245712, "notExplicit", 11, 17, 1, 1, [1577433447], {"otherMs": {"1577433447": 245676}, "albumDate": "2021-12-10", "albumUrl": "https://music.apple.com/us/album/ensuing-cataclysm/1598480612?uo=4"}],
  ["data/verified_track_expansion_v5.csv", 164, 768261809, 140644377, 768261772, "Armin van Buuren's 2013 Top 20", "Dance", "2013-11-18", 521143, "notExplicit", 18, 20, 1, 1, [730870257, 760322240], {"albumDate": "2013-12-13", "albumUrl": "https://music.apple.com/us/album/armin-van-buurens-2013-top-20/768261772?uo=4", "collectionArtistId": 17976294, "collectionArtistName": "Armin van Buuren"}],
  ["data/verified_track_expansion_v5.csv", 29, 1847702856, 4698472, 1847702853, "Psy-Trance Odyssey, Vol. 14", "Trance", "2008-11-04", 358387, "notExplicit", 3, 25, 1, 1, [1462172513], {"albumDate": "2025-11-17", "albumUrl": "https://music.apple.com/us/album/psy-trance-odyssey-vol-14/1847702853?uo=4", "collectionArtistId": 331122, "collectionArtistName": "Various Artists"}]
]) {
  if (!files.has(csv)) files.set(csv, readFileSync(new URL('../' + csv, import.meta.url), 'utf8').split(/\r?\n/));
  const lines = files.get(csv), fields = parseLine(lines[0]), cells = parseLine(lines[csvLine - 1]);
  const original = Object.fromEntries(fields.map((field, i) => [field, cells[i]]));
  const proof = {csv, csvLine, source: original.source, primaryArtist: original.artist, fullCredit: original.artist,
    artistId: String(artistId), collectionId: String(collectionId), appleAlbum: release, genre,
    day, ms, explicit, crossProviderEquivalence: false};
  if (alternatives) proof.slot = { trackNumber, trackCount, discNumber, discCount, alternatives, ...details };
  assert.ok(!byKey.has(key(original)), 'Duplicate Apple release review');
  byKey.set(key(original), { original, trackId, proof });
}

function albumName(value) {
  return norm(value).replace(/ (?:- )?(?:ep|single)$/, '');
}

function reference(row) {
  const ref = byKey.get(key(row));
  if (!ref || row.recording_id || row.bandcamp_track_id || row.album_title || row.release_title) return null;
  const { original, proof } = ref;
  if ((proof.csv === bridge
      ? !original.deezer_track_id || original.source_url !== row.source_url ||
        original.source_url !== 'https://www.deezer.com/track/' + original.deezer_track_id
      : !original.preview_url) || !Number(row.duration_sec) ||
      Math.abs(1000 * row.duration_sec - proof.ms) > 1000 ||
      ['source','preview_url','label','release_date','duration_sec','deezer_track_id'].some(k =>
        String(row[k] || '') !== String(original[k] || ''))) return null;
  if (proof.slot) {
    const { albumDate, albumUrl } = proof.slot;
    // A song can predate the album. Accept only the exact Apple collection
    // reviewed by ID, artist, album title, track count and publication day.
    if (albumDate && (albumDate !== original.release_date || albumDate <= proof.day ||
        !albumUrl.startsWith('https://music.apple.com/us/album/') ||
        !albumUrl.endsWith('/' + proof.collectionId + '?uo=4'))) return null;
    const album = original.album_title || original.label;
    if (!album || albumName(album) !== albumName(proof.appleAlbum) ||
        (original.release_date && original.release_date !== (albumDate || proof.day)) ||
        (proof.csv === v15 && (!original.deezer_track_id || original.status !== 'published'))) return null;
    return ref;
  }
  if (proof.csv === v15) {
    if (!original.deezer_track_id || original.status !== 'published' || original.release_date ||
        (norm(original.label) !== norm(proof.appleAlbum) &&
         norm(original.label) !== norm(proof.appleAlbum.replace(/ - (Single|EP)$/, '')))) return null;
  } else if (original.release_date !== proof.day || proof.day.endsWith('-01-01') ||
      norm(proof.appleAlbum) !== norm(row.song) + ' - single' ||
      (original.label && norm(original.label) !== norm(proof.appleAlbum))) return null;
  return ref;
}

// Historic assets on alternate pages corroborate metadata only. These
// fingerprints grant no permission to select or play an alternate track.
const alternateHashes = new Map([
  [449027343, "393dd37d885ae2903c69f65148a0d55debef4e62815845bdd99ff7242a2b7602"],
  [724087173, "a013aa409acb97620a208af5e7e905b105987e56750c2c9b1f5a43f8f7441f3b"],
  [724087527, "ed518dbe892464f47b85515efe11293a5cf2e79f90e7686b868c9b6e6882a725"],
  [1033817874, "f83b1c1f10f62685d5078b843ec5d33711b2008bf230851454d233c3fc1e61fd"]
]);

function reviewedPage(t, proof, trackId) {
  if (trackShape(t)) return true;
  return t.trackId !== trackId && proof.slot?.alternatives.includes(t.trackId) &&
    alternateHashes.has(t.trackId) && trackMetadataShape(t) && typeof t.previewUrl === 'string' &&
    createHash('sha256').update(t.previewUrl).digest('hex') === alternateHashes.get(t.trackId);
}

export function selectSpecificRelease(index, row) {
  const ref = reference(row);
  if (!ref) return null;
  const { proof, trackId } = ref;
  const pool = (index.titles.get(norm(row.song)) || []).filter(t =>
    norm(t.artistName) === norm(row.artist) && Math.abs(t.trackTimeMillis - row.duration_sec * 1000) <= 2100);
  if (new Set(pool.map(t => t.trackId)).size < 2 || pool.some(t =>
    !reviewedPage(t, proof, trackId) || index.conflicts.has(String(t.trackId)) || String(t.artistId) !== proof.artistId ||
    t.trackExplicitness !== proof.explicit || t.releaseDate?.slice(0, 10) !== proof.day ||
    Math.abs(t.trackTimeMillis - proof.ms) > 200)) return null;
  let exact = pool.filter(t => norm(t.collectionName) === norm(proof.appleAlbum));
  if (proof.slot) {
    // Pin the full set of competing IDs and lengths. Copies of one album
    // must agree on duration and track layout. Only other collections
    // may have an individually recorded difference of at most 200 ms.
    const expected = new Set([trackId, ...proof.slot.alternatives]);
    const layout = ['discNumber', 'discCount', 'trackNumber', 'trackCount'];
    if (pool.length !== expected.size || new Set(pool.map(t => t.trackId)).size !== expected.size ||
        pool.some(t => !expected.has(t.trackId) || t.trackTimeMillis !== (proof.slot.otherMs?.[t.trackId] ?? proof.ms) ||
          !t.collectionName ||
          (albumName(t.collectionName) === albumName(proof.appleAlbum) &&
            (t.trackTimeMillis !== proof.ms || norm(t.collectionName) !== norm(proof.appleAlbum) ||
              layout.some(k => !Number.isSafeInteger(t[k]) || t[k] < 1 || t[k] !== proof.slot[k]))))) return null;
    exact = exact.filter(t => t.trackId === trackId);
    if (proof.slot.collectionArtistId && exact.some(t =>
      t.collectionArtistId !== proof.slot.collectionArtistId ||
      t.collectionArtistName !== proof.slot.collectionArtistName)) return null;
  }
  if (exact.length !== 1) return null;
  const t = exact[0];
  if (t.trackId !== trackId || t.trackTimeMillis !== proof.ms || String(t.collectionId) !== proof.collectionId ||
      t.primaryGenreName !== proof.genre || (!proof.slot && proof.csv !== v15 && (t.trackCount !== 1 || t.trackNumber !== 1))) return null;
  const result = selectRecoveryCandidate(row, exact);
  return result.candidate ? { ...result, selection, evidence: structuredClone(proof) } : null;
}

export function validateSpecificRelease(row, binding) {
  const ref = reference(row);
  assert.ok(ref && binding.proof.selection === selection && !binding.proof.copies && !binding.proof.edition);
  const { proof, trackId } = ref;
  assert.deepEqual(binding.proof.collaboration, proof);
  const url = new URL(binding.recordingUrl);
  assert.ok(binding.id === String(trackId) && binding.artistId === proof.artistId &&
    norm(binding.proof.artist) === norm(row.artist) && norm(binding.proof.song) === norm(row.song) &&
    binding.genre === proof.genre && Math.round(1000 * binding.durationSeconds) === proof.ms &&
    url.origin === 'https://music.apple.com' && url.pathname.endsWith('/' + proof.collectionId) &&
    url.searchParams.getAll('i').join() === binding.id);
  return true;
}
