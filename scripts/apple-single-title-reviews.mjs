// Offline review of named mixes, radio edits and ambiguous words in the
// official track list. The digest pins the verified Apple edition, metadata
// receipt, audio receipt, original artist/title and existing style membership.
const reviews = new Map([
  ["5ce5643f0bf02ad2ff53721f662b49755da99c5eed2ab6836c5ffed3c8ac2309", { id: "1272317144", albumId: "1272316658", album: "Missing You - Single", position: 1, count: 2 }],
  ["282d5bc83f7d51f0e74a43b4bcfc6b3cee780950d332b4113c67ef2f807f72d9", { id: "1601915202", albumId: "1601915200", album: "The House Music Anthem - Single", position: 1, count: 3 }],
  ["951a8bae381bedb7d5eda1971002c8b8254d7b4319fa60822a8c7d228781414f", { id: "57422448", albumId: "57422520", album: "E Samba - EP", position: 1, count: 4 }],
  ["c70a689f95d6d0308c37f510eee983d584010e3a5d399e477fe804c9a0a96ec7", { id: "1694793558", albumId: "1694793431", album: "Adieu (Radio Edit) - Single", position: 1, count: 1 }],
  ["6964eac6660596adfe11a952e85e3635ab75c9c7fb92b096e23c6dc66d626cdf", { id: "1652643046", albumId: "1652642740", album: "Retirement, Vol. 1: Pump it - EP", position: 5, count: 5 }],
  ["3a4a24baa84209e674115e84e79c7204cdb27ef5d0ec9c2e09ed0243117fcd23", { id: "1284108656", albumId: "1284108092", album: "Live or Die / South Manz - Single", position: 1, count: 2 }],
  ["0a96203c5d0370c7e65acec566bb808ce3c601cafebd3708131cfed0a69638ec", { id: "1601915202", albumId: "1601915200", album: "The House Music Anthem - Single", position: 1, count: 3 }],
  ["f2c00172eeba322dd23ee8357e3ebef56022762820d659a4e221058c1e3b8ee1", { id: "121347655", albumId: "121347725", album: "Flashback - EP", position: 1, count: 4 }],
  ["9ff703ed9a16e7416d884483ded41d54d33ab9682a99182feb370a128e20767c", { id: "908975502", albumId: "908975496", album: "Stupid Things I Do - EP", position: 1, count: 4 }],
  ["6c366a9e40404c2807799323aa443e2e644f36a20b6e8100e2018a3c8defd261", { id: "1890584016", albumId: "1890584015", album: "DROKZ043 - Single", position: 1, count: 2 }],
]);

// Call only after validateAppleBinding has recomputed the binding digest.
export function reviewedAppleSingleTitleDigest(binding) {
  const { id, recordingUrl, proof } = binding;
  const review = reviews.get(proof.bindingSha256);
  if (!review) return '';
  const url = new URL(recordingUrl);
  if (binding.provider !== 'apple_music' || review.id !== id ||
      url.origin !== 'https://music.apple.com' || url.searchParams.get('i') !== id ||
      !url.pathname.endsWith('/' + review.albumId) || !/ - (?:Single|EP)$/.test(review.album) ||
      review.position < 1 || review.position > review.count || review.count > 6 ||
      proof.artist !== binding.artist || proof.song !== binding.song ||
      proof.selection !== 'single_exact_provider_match' || !(binding.durationSeconds < 720)) {
    throw new Error('Invalid reviewed single or EP: ' + id);
  }
  return proof.bindingSha256;
}
