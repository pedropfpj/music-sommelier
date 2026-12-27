import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import {WEB_GENRE_STYLES,WEB_GENRE_SOURCES} from './catalog-runtime-sources.mjs';
import {validateReviewedWebGenreCatalog} from './web-genre-catalog-validation.mjs';
import {compactRow,mergeRows} from './build-runtime-catalog.mjs';
import {assertStyleCatalogContract} from './style-catalog-contract.mjs';
const checkRuntime=process.argv.includes('--runtime');
const read=async file=>JSON.parse(await fs.readFile(new URL('../'+file,import.meta.url),'utf8'));
const copy=value=>JSON.parse(JSON.stringify(value));
const manifest=checkRuntime?await read('data/runtime-catalog-v1/manifest.json'):null;
const core=checkRuntime?await read('data/runtime-catalog-v1/core.json'):null;
if(checkRuntime)assertStyleCatalogContract(Object.keys(manifest.styles));
// Keep the expansion additive across scenes, including against the old catalog.
const sceneFiles = [...WEB_GENRE_SOURCES.keys()].filter(file => /-2026122[67]\.json$/.test(file));
assert.equal(sceneFiles.length, 11);
const sceneStyles = new Set(sceneFiles.map(file => WEB_GENRE_SOURCES.get(file)));
const seenCredits = new Set(), seenIds = new Set(), seenUrls = new Set(), seenArtists = new Set();
const creditKey = name => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
function remember(row) {
  seenCredits.add(creditKey(row.artist));
  seenIds.add(row.recording_id);
  seenUrls.add(row.preview_url);
}
if (checkRuntime) {
  for (const [style, path] of Object.entries(manifest.styles)) {
    if (!sceneStyles.has(style)) (await read('data/runtime-catalog-v1/'+path)).forEach(remember);
  }
}
const results=[];
// The Dec 18 supplemental pack predates providerMetadata.coverArtUrl. Its
// separate muted WebKit receipts bind the preview, and the original nine
// recording/cover/hash tuples are pinned below to detect artwork swaps.
const supplementalCovers=[];
for(const [file,style]of WEB_GENRE_SOURCES){
 const payload=await read(file),definition=WEB_GENRE_STYLES.get(style);
 const rows=validateReviewedWebGenreCatalog(payload,style,file);
 const artists=new Set(payload.records.map(({row,proof})=>proof.artistExternalId||row.artist.normalize('NFKC').toLowerCase().trim()));
 assert.ok(artists.size>=6,`${style}: fewer than six distinct provider artists`);
 const compact=new Map();
 for(const {row,proof}of payload.records){
  assert.equal(row.universe,definition.universe);
  if (sceneStyles.has(style)) {
    assert.ok(!seenCredits.has(creditKey(row.artist)), row.artist + ': duplicate artist credit');
    assert.ok(!seenArtists.has(proof.artistExternalId), row.artist + ': repeated artist ID');
    assert.ok(!seenIds.has(row.recording_id) && !seenUrls.has(row.preview_url), row.song + ': repeated recording');
    if (style === 'indie_brasileiro') assert.match(proof.providerMetadata.copyright, /dist\. Tratore/i);
    assert.ok(!row.source_tags.split(';').includes('provider_preview_verified'));
    seenArtists.add(proof.artistExternalId);
    remember(row);
  }
  assert.ok(!row.bpm&&!row.bpm_exact&&!proof.bpmExact,`${style}: unmeasured tempos must remain unknown`);
  assert.ok(!row.energy||row.energy==='unknown');assert.ok(!row.vocals||row.vocals==='unknown');assert.ok(!row.context);
  if (style === 'trap_brasileiro' || style === 'trap_rap') {
    const {rms544,durationMs}=proof.previewCheck.envelope;
    assert.match(rms544,/^[A-Za-z0-9+/]{726}==$/);
    const levels=Buffer.from(rms544,'base64');
    assert.equal(levels.length,544);
    assert.ok(new Set(levels).size>8);
    assert.ok(Math.abs(durationMs-proof.previewCheck.decode.durationSec*1000)<250);
  }
  const tags=new Set(row.source_tags.split(';'));assert.ok(tags.has('bpm_unknown')&&tags.has('vocals_unknown'));
  if (proof.requiredTags.includes('automatic_variety_20261218c')) {
   const playback=proof.browserPlayback;
   assert.ok(tags.has('audio_browser_verified') && proof.previewCheck.browserPlaybackVerified === true);
   assert.equal(playback.engine,'WebKit');
   assert.ok(playback.sourceBound && playback.muted && playback.extraPlayCalls === 0 && playback.minimumObservedSeconds >= 3);
   assert.equal(playback.recordingId,row.recording_id);
   assert.equal(playback.previewUrl,row.preview_url);
   assert.equal(playback.artist,row.artist);
   assert.equal(playback.song,row.song);
   assert.match(playback.receiptSha256,/^[a-f0-9]{64}$/);
   assert.equal(proof.coverCheck.httpStatus,200);
   assert.ok(proof.coverCheck.width>=300 && proof.coverCheck.height>=300);
   supplementalCovers.push([row.recording_id,row.cover_art_url,proof.coverCheck.sha256]);
  } else {
   assert.equal(tags.has('audio_browser_verified'),false,'Provider decoding must not be relabeled as browser playback');
   if(row.cover_art_url)assert.equal(row.cover_art_url,proof.providerMetadata?.coverArtUrl,`${style}: artwork belongs to the provider recording`);
  }
  const expected=compactRow(row,file);assert.ok(expected);compact.set(row.recording_id,expected);
  const legacy={...expected,source:'legacy_fixture',source_tags:'',recording_id:'deezer:1',deezer_track_id:'1',bpm:'128',preview_url:'https://old.example/other-master.mp3'};
  assert.deepEqual(mergeRows(legacy,expected),expected);assert.deepEqual(mergeRows(expected,legacy),expected);
 }
 assert.equal(compact.size,rows.length);
 const first=payload.records[0];
 for(const change of [
  p=>{p.records[0].row.source='unapproved';},p=>{p.records[0].row.universe='electronic';},
  p=>{p.records[0].row.song+=' (different version)';},p=>{p.records[0].row.recording_id='apple_music:1';},
  p=>{p.records[0].row.preview_url='https://old.example/another.m4a';},p=>{p.records[0].row.genre_evidence_url='https://music.apple.com/us/playlist/other/pl.other';},
  p=>{p.records[0].proof.editorialMembership.recordingId='apple_music:1';},p=>{p.records[0].proof.editorialMembership.playlistId='pl.other';},
  p=>{const check=p.records[0].proof.previewCheck;if(check.method==='HEAD')check.httpStatus=404;else check.decode.succeeded=false;},p=>{p.records[0].row.bpm='90-110';},
  p=>{p.records[0].row.bpm_exact='128';},p=>{p.records[0].row.deezer_track_id='1';},
  p=>{p.records[0].row.source_tags+=';audio_browser_verified';},
  p=>{p.records.push(copy(first));}
 ]){const invalid=copy(payload);change(invalid);assert.throws(()=>validateReviewedWebGenreCatalog(invalid,style,file),`${style}: altered authority must fail before building`);}
 for(const tag of first.proof.requiredTags){const invalid=copy(payload);invalid.records[0].row.source_tags=first.row.source_tags.split(';').filter(value=>value!==tag).join(';');assert.throws(()=>validateReviewedWebGenreCatalog(invalid,style,file));}
 if(checkRuntime){
  assert.ok(core.every(row=>row.style!==style),`${style}: web-only style leaked into startup/native core`);
  const shard=await read('data/runtime-catalog-v1/'+manifest.styles[style]);
  assert.equal(manifest.counts[style],rows.length);assert.equal(shard.length,rows.length);
  assert.equal(new Set(shard.map(row=>row.recording_id)).size,rows.length);
  for(const row of shard)assert.deepEqual(row,compact.get(row.recording_id),`${style}: every proof must ship exactly its complete recording snapshot`);
 }
 results.push({style,records:rows.length,artists:artists.size});
}
assert.equal(supplementalCovers.length,9);
assert.equal(createHash('sha256').update(JSON.stringify(supplementalCovers.sort())).digest('hex'),
 '3c95e3da46e8bb33755464a5a8c38e0ec757ec71d0096e8ae5ae535209271678', 'Dec 18 supplemental recording/cover bindings changed');
console.log(JSON.stringify({passed:true,complete:true,runtime:checkRuntime,styles:results.length,recordings:results.reduce((sum,row)=>sum+row.records,0),minimumArtists:Math.min(...results.map(row=>row.artists)),results,evidence:'Editorial receipts with provider checks by pack (HEAD or decode); no new browser playback or audio availability claim'}));
