// Additional remixers credited in an edition title but absent from its
// performer field. Do not infer performers from arbitrary mix names.
const remixers = new Map([
  ['1037349939', "Sean Tyas"],
  ['1099849446', "Hybrid Theory"],
  ['1213892463', "Imaginarium"],
  ['1259705030', "Technikore & JTS"],
  ['1344432410', "Four Tet"],
  ['1454602606', "Hi Profile"],
  ['1455042758', "Talamasca"],
  ['1459321294', "Aura Vortex"],
  ['1483988917', "Sosa"],
  ['1488086309', "L-Side"],
  ['1505975397', "Croatia Squad"],
  ['1517093330', "Hedex"],
  ['1519958604', "Ben Gold"],
  ['1610276951', "EMBRZ"],
  ['1623603665', "Obskür"],
  ['1637130611', "Purple Disco Machine & Lorenz Rhode"],
  ['1666077051', "Mochakk"],
  ['1672545712', "Mark Sherry"],
  ['1677340219', "Killerwatts"],
  ['1715050674', "Bk"],
  ['1725152309', "Altered State"],
  ['1728455808', "A.M.C"],
  ['1730639706', "Faders"],
  ['1730770926', "Sesto Sento"],
  ['1742931542', "Imagine Mars"],
  ['1743968679', "&ME"],
  ['1781277161', "t e s t p r e s s"],
  ['1783153645', "Holy Priest"],
  ['1783985775', "Sandy Rivera"],
  ['1798224093', "Groundbass"],
  ['1801798704', "DigiCult"],
  ['1823614846', "Low Steppa"],
  ['1829953557', "Ben Kim"],
  ['1836126959', "Two Lanes"],
  ['1846358146', "Marco Carola"],
  ['1855841895', "Acid Punks"],
  ['1859704003', "DigiCult"],
  ['1862824522', "Hot Since 82"],
  ['1872539406', "Westend"],
  ['1882748691', "Faders & Blazy"],
  ['1884577316', "Gorovich"],
  ['1888137251', "Django Django"],
  ['1889119390', "Act of Rage"],
  ['6766370009', "Darren Styles"],
  ['6794118791', "Artifex"],
  ['901971372', "Miguel Campbell"],
]);

export function reviewedRemixer(binding) {
  const name = remixers.get(binding.id);
  if (!name) return '';
  if (!binding.proof.collaboration || !binding.proof.song.includes(name)) {
    throw new Error('Unbound remix credit: ' + binding.id);
  }
  return name;
}
