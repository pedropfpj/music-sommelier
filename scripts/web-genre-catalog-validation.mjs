import assert from 'node:assert/strict';
import {WEB_GENRE_CATALOG_SOURCE,WEB_GENRE_CATALOG_TAGS,WEB_GENRE_STYLES} from './catalog-runtime-sources.mjs';

const identity=value=>typeof value==='string'?value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '):'';
const tags=row=>new Set(String(row?.source_tags||'').split(/[;,|]/).map(value=>value.trim()));
const https=value=>{try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url:null;}catch{return null;}};
const appleId=url=>url?.searchParams.get('i')||url?.pathname.split('/').at(-1);
export function isReviewedWebGenreRow(row) {
  const style=WEB_GENRE_STYLES.get(row?.style);
  return Boolean(style&&row.source===WEB_GENRE_CATALOG_SOURCE&&row.universe===style.universe&&
    WEB_GENRE_CATALOG_TAGS.every(tag=>tags(row).has(tag))&&/^(?:apple_music|bandcamp|soundcloud):[1-9]\d*$/.test(row.recording_id||''));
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
    for(const tag of WEB_GENRE_CATALOG_TAGS)assert.ok(proof.requiredTags.includes(tag),`${where}: missing bound tag ${tag}`);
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
