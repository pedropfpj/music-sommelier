import assert from 'node:assert/strict';
import genres from '../web-genres.js';
import {WEB_GENRE_CATALOG_SOURCE,WEB_GENRE_STYLES} from './catalog-runtime-sources.mjs';

// Only these additional editorial lists may use metadata + HEAD receipts.
// This is not proof of decoding or playback. Never downgrade older packs.
const playlistIds = {
  amapiano: ["pl.3ccafbaedb6e4c69bcc8f43da5ce4e66", "pl.596bc74bab694f1da1f8b388593934b4"],
  bachata: ["pl.8956f99f017c44daad3915b9982da320", "pl.cf5462b6e6904343940e616a8a96a68c", "pl.5cb0d34dbd7e4e2b9fe3143baa2795bf", "pl.6a0d1618468f42fabf6ffe0ab83cce2a", "pl.f55d9cf991fa4741a1f6f0893752fd4a", "pl.e20264dbd8444b4c8720e1512b042aa4"],
  indie_pop: ["pl.9d8a8fd0612545f88a509e396c4f1d12"],
  cumbia: ["pl.d41a48b38549467e8ec9513c8d014ffc", "pl.0e5833768b244e2680c65d23c6cffbee"],
  death_metal: ["pl.2312b05b8b554b62bcc0b96d764b84bc", "pl.018ddac105ed408187a8f1297570a08d"],
  black_metal: ["pl.111cbeb1e7be429ba4839a5eca658a3b", "pl.77639d0e67a64477b77af61fdc6ae098", "pl.f2a0894f01274bec9cca97fd0335c775"],
  kpop: ["pl.6a3c854a49a542739e5d57291b27e122", "pl.27ef9ad4441e411685fb4a1780554242", "pl.aa223e8b7d274f6d81b31806d7653b72"],
  afrobeats: ["pl.5f435f55d253405abe15d0348831887d","pl.dc349df19c6f410d874c197db63ecfed"],
  blues: ["pl.d74e1e2a25bc4d8885599427ffdb1ed5","pl.e728b8d686f4476087a9dcec88cb46d6"],
  country: ["pl.49bd07a170f04fc4bde5a4f2cb5fb9c2","pl.7710a9f7931149e4a966dfb798ae5dc8"],
  dancehall: ["pl.6f6a3b3ea84140d2accad4e8cba793e4","pl.9fc8b039ccc04e09ae5a03bc09da7f3d"],
  dub: ["pl.50887d71abf24efbaca3be0110cdbf30"],
  folk: ["pl.ced4e8788cab46e7982ba4a26e5211a7"],
  forro: ["pl.95c2f996f8d54ff3ae0b507f7a221d3e","pl.dc75888ebd894839b8853b1a446ef188"],
  funk_soul: ["pl.b5f2adcaded249569a94e9b8a87da6aa","pl.d3a816dac5504f4fa364ccab8ba40061"],
  jazz: ["pl.59d68541a5a140c099f17ddf457345a6"],
  metal: ["pl.cd0d991ea9b74d6298e094799ea94ee7"],
  mpb: ["pl.568624b7bd0648bcb339938b8a639f65","pl.cf1df0f00f9b4ad7be939d6b9552a160"],
  pop: ["pl.0492d7a40c224b5285f5770c428f0ccb","pl.f2ced88c99434a1785a2e343c7e116da"],
  rap_brasileiro: ["pl.3033f9343e1d45bab399ddf30a36c5a9","pl.7b0c6b5477194aaa9984b47497f8c03e"],
  reggae: ["pl.70e5370006504b09bff1119a281119f0"],
  rnb: ["pl.5c7a6dfe62c647849e9679dae0b6b560","pl.ffa2178ab08f4080bcf4075e14a1c3fe"],
  salsa: ["pl.343b8e998a924d24985827b2db873c56","pl.9e77a60789ce44e4bcd1ddfacb6df700"],
  samba: ["pl.fe95bd8edf2843448a546baee73a2590"],
  sertanejo: ["pl.b87edd8354884c78a9ccdd00dd7e4ad6"],
  soul: ["pl.3c58cd0c6c104ba9a4b0bceaf6540e5e","pl.dd4d9b5fe58749a5b3c169c59a209453"],
  indie_brasileiro: ['pl.b6429e2e46df4c5cae927fa8652820b9','pl.3d66004375bf42d495beedaf4dcd3695'],
  rock_brasileiro: ['pl.ddc8e81b526941258ecb814ba584eaaa','pl.7cb43bbf8536403a8ec65964c97f00c7',
    'pl.cf3b91f76ef14b6eaeb009f2dcbf3a01','pl.a5bd91820b954e84bf902409e4716768',
    'pl.d6834a2b76b94b2786a0c5aaa3ead050','pl.91ef3bd2297a48338c4eb2bbc7e12018'],
  indie_folk: ['pl.ad5fb94a637445e7913da978dbe91e55'],
  lofi_beats: ['pl.77055fb413904077921fab4f2fc92f3d',
    'pl.4042f9cbc9514346822231fc3d1997df','pl.ebe6bab0528a486cbcef25fbca0cf4b8']
};
const identity=value=>typeof value==='string'?value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'';
const tags=row=>new Set(String(row?.source_tags||'').split(/[;,|]/).map(value=>value.trim()));
const https=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url:null;}catch{return null;}};
const appleId=url=>url?.searchParams.get('i')||url?.pathname.split('/').at(-1);
export function isReviewedWebGenreRow(row) {
  const style=WEB_GENRE_STYLES.get(row?.style);
  return Boolean(style&&row.source===WEB_GENRE_CATALOG_SOURCE&&row.universe===style.universe&&
    genres.recordingTags(style,row.recording_id).every(tag=>tags(row).has(tag))&&/^(?:apple_music|bandcamp|soundcloud):[1-9]\d*$/.test(row.recording_id||''));
}
export function validateReviewedWebGenreCatalog(payload,styleId,file='reviewed web catalog') {
  const definition=WEB_GENRE_STYLES.get(styleId);
  assert.ok(definition,`${file}: unconfigured web style`);
  assert.equal(payload?.version,1,`${file}: version`);assert.equal(payload.style,styleId,`${file}: style`);
  assert.ok(Array.isArray(payload.records)&&payload.records.length,`${file}: records required`);
  for(const field of ['identityAliases','performerMemberships','recordingParticipants'])assert.ok(Array.isArray(payload[field]),`${file}: ${field}`);
  const recordings=new Set();
  for(const {row,proof} of payload.records){
    const where=`${file}: ${row?.recording_id||'unknown recording'}`;
    assert.equal(row?.style,styleId,`${where}: row style`);
    assert.ok(isReviewedWebGenreRow(row),`${where}: exclusive source/style/universe/tags required`);
    assert.equal(proof?.style,styleId,`${where}: proof style`);
    for(const field of ['artist','song'])assert.ok(identity(row[field])&&identity(row[field])===identity(proof[field]),`${where}: exact ${field}`);
    assert.equal(row.recording_id,proof.recordingId,`${where}: recording ID`);
    assert.ok(!recordings.has(row.recording_id),`${where}: duplicate recording`);recordings.add(row.recording_id);
    assert.equal(row.source_url,proof.recordingUrl,`${where}: recording URL`);
    assert.equal(row.genre_evidence_url,proof.evidenceUrl,`${where}: editorial evidence URL`);
    for (const field of ['bpm_exact','tempo','tempo_bpm','track_bpm','tempo_profile','bpm_guide']) {
      assert.ok(row[field] === undefined || row[field] === '', `${where}: alternate tempo fields cannot override the bound canonical BPM`);
    }
    if (row.bpm !== undefined && row.bpm !== '') {
      assert.ok(Number.isFinite(Number(row.bpm)) && Number(row.bpm) > 0, `${where}: BPM must be measured, not a range or guide`);
    }
    assert.equal(Number(row.bpm)||0,Number(proof.bpmExact)||0,`${where}: exact BPM or unknown`);
    assert.ok(!(tags(row).has('bpm_unknown') && Number(row.bpm)), `${where}: unknown BPM cannot assert a measured tempo`);
    assert.ok(Array.isArray(proof.requiredTags)&&proof.requiredTags.length,`${where}: proof tags`);
    const required = genres.recordingTags(definition,row.recording_id);
    for(const tag of required)assert.ok(proof.requiredTags.includes(tag),`${where}: missing bound tag ${tag}`);
    for(const tag of proof.requiredTags)assert.ok(tags(row).has(tag),`${where}: tag is not on the recording`);
    assert.ok(Number.isFinite(Date.parse(proof.checkedAt)),`${where}: checked date`);
    const recording=https(proof.recordingUrl),evidence=https(proof.evidenceUrl);
    assert.ok(recording&&evidence,`${where}: public HTTPS sources`);
    if(proof.provider==='apple_music'){
      for (const field of ['deezer_track_id','bandcamp_track_id','bandcamp_track_url','soundcloud_track_id','soundcloud_track_url','youtube_track_url','spotify_track_url']) {
        assert.ok(row[field] === undefined || row[field] === '', `${where}: unrelated provider IDs cannot join an Apple recording snapshot`);
      }
      assert.match(proof.appleTrackId||'',/^[1-9]\d*$/,`${where}: Apple ID`);
      assert.equal(row.recording_id,`apple_music:${proof.appleTrackId}`);
      assert.equal(recording.origin,'https://music.apple.com');assert.equal(appleId(recording),proof.appleTrackId);
      const preview=https(proof.previewUrl);assert.ok(preview&&preview.origin==='https://audio-ssl.itunes.apple.com'&&/^\/itunes-assets\/AudioPreview/.test(preview.pathname)&&!preview.search&&!preview.hash,`${where}: exact provider preview`);
      assert.equal(row.preview_url,proof.previewUrl,`${where}: preview binding`);
      const editorial=proof.editorialMembership,editorialRecording=https(editorial?.recordingUrl);
      assert.ok(editorial&&editorialRecording,`${where}: recording-level editorial membership`);
      assert.equal(editorial.recordingId,row.recording_id);assert.equal(appleId(editorialRecording),proof.appleTrackId);
      assert.equal(editorialRecording.origin,'https://music.apple.com');assert.equal(evidence.origin,'https://music.apple.com');
      assert.ok(evidence.pathname.endsWith('/'+editorial.playlistId)&&/^pl\.[a-z0-9]+$/i.test(editorial.playlistId),`${where}: playlist binding`);
      assert.ok(Number.isInteger(editorial.position)&&editorial.position>0,`${where}: editorial position`);
      assert.match(editorial.htmlSha256||'',/^[a-f0-9]{64}$/);assert.ok(Number.isFinite(Date.parse(editorial.checkedAt)));
      const check=proof.previewCheck;
      if (required.includes('provider_headers_checked')) {
        if (required.includes('artist_expansion_20261227')) {
          assert.match(editorial.author, /^Apple Music\b/);
          assert.equal(proof.appleTrackId, String(Number(proof.appleTrackId)));
          assert.equal(proof.providerMetadata.originalArtworkUrl100.replace('100x100bb','600x600bb'), row.cover_art_url);
        }
        assert.ok(playlistIds[styleId]?.includes(editorial.playlistId), `${where}: wrong playlist`);
        assert.ok(proof.providerMetadata?.copyright && /^[1-9]\d*$/.test(proof.artistExternalId));
        assert.equal(row.cover_art_url,proof.providerMetadata.coverArtUrl);
        assert.match(row.cover_art_url,/^https:\/\/is\d+-ssl\.mzstatic\.com\/image\//);
        assert.ok(!tags(row).has('provider_preview_verified') && !tags(row).has('audio_browser_verified'));
        for (const [response,type] of [[check,/^audio\//],[proof.coverCheck,/^image\//]]) {
          assert.equal(response?.method,'HEAD');
          assert.equal(response.httpStatus,200);
          assert.match(response.contentType,type);
          assert.ok(Number.isSafeInteger(response.contentLength) && response.contentLength>0);
          assert.ok(Number.isFinite(Date.parse(response.checkedAt)));
          assert.ok(!response.decode && !response.browserPlaybackVerified);
        }
        continue;
      }
      assert.equal(check?.httpStatus,200,`${where}: provider preview response`);assert.ok(check.bytes>0&&/^audio\//i.test(check.contentType||''),`${where}: audio payload`);
      assert.match(check.sha256||'',/^[a-f0-9]{64}$/);assert.equal(check.decode?.succeeded,true,`${where}: provider sample decodes`);
      assert.ok(check.decode.durationSec>=1&&check.decode.decodedBytes>0,`${where}: decoded sample duration`);
      if(tags(row).has('audio_browser_verified'))assert.equal(check.browserPlaybackVerified,true,`${where}: decoding alone is not browser playback`);
    }else{
      // New providers must bring their exact binding contract before shipping.
      assert.fail(`${where}: unsupported provider for the web genre editorial contract`);
    }
  }
  return payload.records.map(record=>record.row);
}
