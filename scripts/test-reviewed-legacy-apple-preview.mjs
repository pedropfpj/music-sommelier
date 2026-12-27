// Offline real published Schranz recordings; transport capability is not a new media test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
const option=name=>process.argv.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
const source=await readFile(option('app-source')||new URL('../app.js',import.meta.url),'utf8');
const packPath='data/automatic-style-previews/schranz.json',packBytes=await readFile(new URL('../'+packPath,import.meta.url)),payload=JSON.parse(packBytes);
const sha=b=>createHash('sha256').update(b).digest('hex'),copy=x=>JSON.parse(JSON.stringify(x));
const tag='style_depth_reviewed_20261210';
// Only the original twelve recordings use the Music directory exception.
// Later additions must pass the ordinary AudioPreview rules, even with the same source tag.
const legacyIds=new Set([
  '969019976','969019981','969019982','969019983','969020016','969020018',
  '969020019','969020021','969020022','969020024','969020025','969020027'
].map(id=>'apple_music:'+id));
const records=payload.records.filter(r=>legacyIds.has(r.row.recording_id));
assert.equal(new Set(payload.records.map(r=>r.row.recording_id)).size,payload.records.length,'Repeated Schranz recording');
assert.equal(records.length,legacyIds.size,'Missing original approved Schranz recordings');
const discovery=createRequire(import.meta.url)('../discovery-experience.js');
function context(){const c=createAppRuntimeTestContext(source);c.window.SonicDiscoveryExperience=discovery;c.window.location.protocol='http:';c.document.documentElement.dataset.webAudience='true';c.saveDynamicCatalogCache=()=>{};c.saveProgress=()=>{};c.fetch=async()=>{throw Error('Provider requests forbidden in offline transport regression');};return c;}
function trackFor(c,record){const mini={...copy(payload),records:[copy(record)],identityAliases:[],performerMemberships:[],recordingParticipants:[]};const rows=c.registerReviewedStyleCatalog('schranz',mini);c.mergeExternalDatasetRows(rows,'dataset_local_runtime_schranz');return c.styleScopedEligibleTracks({style:'schranz',bpm:''}).find(t=>c.catalogTrackRecordingIds(t).includes(record.row.recording_id));}
const accepted=[],negativeResults=[];
const app=context();
for(const {row,proof} of payload.records){
  assert.equal(row.style,'schranz');
  assert.equal(row.source,tag);
  assert.ok(app.reviewedCatalogRowMatches(row,proof),'Invalid reviewed recording: '+row.recording_id);
  if(legacyIds.has(row.recording_id)) continue;
  const url=new URL(row.preview_url);
  assert.match(url.pathname,/^\/itunes-assets\/AudioPreview\d*\/.+\.m4a$/);
  assert.equal(url.search+url.hash+url.username+url.password,'');
  assert.equal(proof.previewCheck.decode.succeeded,true);
  assert.equal(proof.previewCheck.finalUrl,row.preview_url);
  assert.equal(proof.browserPlayback.sourceBound,true);
  assert.equal(proof.browserPlayback.recordingId,row.recording_id);
  assert.equal(proof.browserPlayback.previewUrl,row.preview_url);
  assert.ok(proof.browserPlayback.minimumObservedSeconds>=3);
}
for(const record of records){
 const{row,proof}=record,u=new URL(row.preview_url);assert.equal(u.origin,'https://audio-ssl.itunes.apple.com');assert.match(u.pathname,/^\/itunes-assets\/Music[135]\/v4\/.+\.m4a$/);assert.equal(u.search+u.hash,'');assert.equal(row.preview_url,proof.previewUrl);assert.equal(row.recording_id,proof.recordingId);assert.equal(proof.previewCheck.status,'available_http_decoded');assert.equal(proof.previewCheck.decode.succeeded,true);assert.equal(proof.previewCheck.finalUrl,row.preview_url);assert.equal(proof.browserPlayback.sourceBound,true);assert.equal(proof.browserPlayback.previewUrl,row.preview_url);assert.equal(proof.browserPlayback.recordingId,row.recording_id);assert.ok(proof.browserPlayback.minimumObservedSeconds>=3);
 const c=context(),t=trackFor(c,record);assert.ok(t,'Actual published own edition must reach the strict style pool: '+row.recording_id);assert.deepEqual([...c.automaticDiscoveryPreviewCandidates(t)],[row.preview_url],'The original legacy Apple URL must be admitted without rewriting it');assert.equal(c.trackHasAutomaticDiscoveryPreview(t),true,'Actual proved recording must be ready automatically: '+row.recording_id);assert.equal(c.trackMatchesBpmPreference(t,'125-145'),false,'Unknown tempo is not fabricated');accepted.push(row.recording_id);
 const raw={...t,source:'dynamic_dataset_local_runtime_schranz',catalogMetadata:{...row}};assert.deepEqual([...c.automaticDiscoveryPreviewCandidates(raw)],[],'Unbound raw Music directory import must not inherit reviewed capability');
 t.artistPreviewFallback={previewUrl:row.preview_url};assert.deepEqual([...c.automaticDiscoveryPreviewCandidates(t)],[],'Artist fallback taint cannot be laundered by reviewed transport');t.artistPreviewFallback=null;
 c.document.documentElement.dataset.sonicNativeApp='true';assert.deepEqual([...c.automaticDiscoveryPreviewCandidates(t)],[],'The new transport exception is web-only');delete c.document.documentElement.dataset.sonicNativeApp;
}
const first=records[0];
const changes=[
 ['unapproved-source',r=>{r.row.source='unreviewed';r.row.source_tags=r.row.source_tags.split(';').filter(t=>t!==tag).join(';');r.proof.requiredTags=r.proof.requiredTags.filter(t=>t!==tag);}],
 ['no-http-receipt',r=>{delete r.proof.previewCheck;}],['no-decode-proof',r=>{r.proof.previewCheck.decode.succeeded=false;}],['wrong-http-final-url',r=>{r.proof.previewCheck.finalUrl+='?other';}],
 ['no-browser-receipt',r=>{delete r.proof.browserPlayback;}],['source-unbound',r=>{r.proof.browserPlayback.sourceBound=false;}],['short-browser-progress',r=>{r.proof.browserPlayback.minimumObservedSeconds=2.999;}],
 ['different-browser-id',r=>{r.proof.browserPlayback.recordingId='apple_music:999';}],['different-browser-source',r=>{r.proof.browserPlayback.previewUrl+='?other';}],
 ['missing-audio-tag',r=>{r.row.source_tags=r.row.source_tags.split(';').filter(t=>t!=='audio_browser_verified').join(';');r.proof.requiredTags=r.proof.requiredTags.filter(t=>t!=='audio_browser_verified');}],
 ['foreign-host',r=>{r.row.preview_url=r.proof.previewUrl=r.row.preview_url.replace('audio-ssl.itunes.apple.com','example.com');}],
 ['non-approved-directory',r=>{r.row.preview_url=r.proof.previewUrl=r.row.preview_url.replace(/\/Music[135]\//,'/Music6/');}],
 ['query-token',r=>{r.row.preview_url=r.proof.previewUrl=r.row.preview_url+'?token=unreviewed';}],['fragment',r=>{r.row.preview_url=r.proof.previewUrl=r.row.preview_url+'#unreviewed';}],
 ['credentials',r=>{r.row.preview_url=r.proof.previewUrl=r.row.preview_url.replace('https://','https://user:pass@');}],
 ['changed-row-url-only',r=>{r.row.preview_url=r.row.preview_url.replace(/[^/]+\.m4a$/,'different.m4a');}],['changed-own-id',r=>{r.row.recording_id='apple_music:999';}]
];
for(const[name,change]of changes){const r=copy(first);change(r);const c=context();let t=null,error=null;try{t=trackFor(c,r);}catch(e){assert.match(e.message,/unbound_reviewed_style_recording/);error=e.message;}assert.ok(!t||c.automaticDiscoveryPreviewCandidates(t).length===0,'Reject tainted reviewed transport: '+name);negativeResults.push({name,rejected:true,phase:error?'proof-registration':'automatic-candidate'});}
console.log(JSON.stringify({passed:true,actualPublishedRecordings:accepted.length,positiveRecordingIds:accepted,perRecordingNegatives:['unbound-raw','artist-fallback','native'].length*records.length,proofAndTransportNegatives:negativeResults,sourceHash:sha(source),publishedPackSha256:sha(packBytes),networkRequests:0,mediaLoads:0,scope:'Real published payload + actual proof/import/strict-style/automatic functions offline. Prior receipts are checked as declarations; no new HTTP/browser playback claim.'}));
