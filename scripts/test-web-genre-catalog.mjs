import assert from 'node:assert/strict';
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
const results=[];
for(const [file,style]of WEB_GENRE_SOURCES){
 const payload=await read(file),definition=WEB_GENRE_STYLES.get(style);
 const rows=validateReviewedWebGenreCatalog(payload,style,file);
 const artists=new Set(payload.records.map(({row,proof})=>proof.artistExternalId||row.artist.normalize('NFKC').toLowerCase().trim()));
 assert.ok(artists.size>=6,`${style}: fewer than six distinct provider artists`);
 const compact=new Map();
 for(const {row,proof}of payload.records){
  assert.equal(row.universe,definition.universe);
  assert.ok(!row.bpm&&!row.bpm_exact&&!proof.bpmExact,`${style}: unmeasured tempos must remain unknown`);
  assert.ok(!row.energy||row.energy==='unknown');assert.ok(!row.vocals||row.vocals==='unknown');assert.ok(!row.context);
  const tags=new Set(row.source_tags.split(';'));assert.ok(tags.has('bpm_unknown')&&tags.has('vocals_unknown'));
  assert.equal(tags.has('audio_browser_verified'),false,'Provider decoding must not be relabeled as browser playback');
  if(row.cover_art_url)assert.equal(row.cover_art_url,proof.providerMetadata?.coverArtUrl,`${style}: artwork belongs to the provider recording`);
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
  p=>{p.records[0].proof.previewCheck.decode.succeeded=false;},p=>{p.records[0].row.bpm='90-110';},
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
console.log(JSON.stringify({passed:true,complete:true,runtime:checkRuntime,styles:results.length,recordings:results.reduce((sum,row)=>sum+row.records,0),minimumArtists:Math.min(...results.map(row=>row.artists)),results,evidence:'Exact editorial/provider preview and decode receipts; no new browser playback or audio availability claim'}));
