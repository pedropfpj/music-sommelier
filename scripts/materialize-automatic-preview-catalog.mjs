import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

// Materialization only: this never requests metadata or audio. Verification
// receipts describe candidate playback; integrated swipe acceptance is separate.
const root=fileURLToPath(new URL('../',import.meta.url));
const arg=name=>process.argv.find(value=>value.startsWith(`--${name}=`))?.slice(name.length+3);
const digest=value=>createHash('sha256').update(value).digest('hex');
const read=async name=>{const bytes=await fs.readFile(path.resolve(root,name));return{value:JSON.parse(bytes),sha256:digest(bytes)};};
function proposalRecordingParticipants(proposal) {
 // New aliases/group membership need independent identity authority. This
 // writer accepts only literal per-recording credits, never identity inference.
 for(const field of ['identityAliases','performerMemberships']){
  const values=proposal[field]??[];assert.ok(Array.isArray(values));
  assert.equal(values.length,0,'New '+field+' requires separate reviewed authority');
 }
 const relations=proposal.recordingParticipants??[];assert.ok(Array.isArray(relations));
 const originals=new Map(proposal.records.map(item=>[item.row.recording_id,item]));
 assert.equal(originals.size,proposal.records.length);
 const allowedById=new Map(),explicitById=new Map(),literalFeaturesById=new Map();
 const creditText=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ');
 for(const {row,proof} of proposal.records){
  assert.equal(row.artist,proof.artist);assert.equal(row.song,proof.song);
  assert.equal(row.recording_id,proof.recordingId);assert.equal(row.recording_id,`apple_music:${proof.appleTrackId}`);
  const names=new Set([row.artist]),explicit=new Set(),sources=proof.participantCreditSources??[];
  assert.ok(Array.isArray(sources));
  for(const credit of sources){
   assert.ok(credit&&typeof credit.value==='string'&&credit.value&&credit.value===credit.value.trim(),'Literal participant credit required');
   if(credit.field==='artistName'){
    assert.equal(credit.value,row.artist,'Main credit must preserve the complete provider artistName');continue;
   }
   assert.equal(credit.field,'trackName','Only recording-title credits may add a participant');
   assert.ok(typeof credit.substring==='string'&&credit.substring&&row.song.includes(credit.substring),'Credit substring must occur literally in the full recording title');
   if(credit.kind==='inline_with_credit'){
    const match=[...row.song.matchAll(/(?:^|\s)w\/([^()[\]]+?)(?=\s*(?:\(|\[|$))/gi)]
     .find(part=>part[0].trim()===credit.substring && part[1].trim()===credit.value);
    assert.ok(match,'An inline collaborator must match the complete w/ credit in the recording title');
    names.add(credit.value);explicit.add(credit.value);continue;
   }
   assert.ok((credit.substring.startsWith('(')&&credit.substring.endsWith(')'))||(credit.substring.startsWith('[')&&credit.substring.endsWith(']')),'Credit brackets must be an explicit paired title credit');
   let named;
   if(credit.kind==='explicit_named_remixer_credit')named=credit.substring.match(/^[\[(](.+?) Remix[\])]$/i)?.[1];
   else if(credit.kind==='explicit_named_version_credit'){
    const version=credit.substring.slice(1,-1);
    const roles=['Classic Club Remix','UK Hardcore Remix','Radio Edit','Dub Rework','Edit','Mix','Works'];
    const role=roles.find(suffix=>version.endsWith(' '+suffix));
    if(role)named=version.slice(0,-role.length-1);
   }
   else if(credit.kind==='explicit_feature_credit')named=credit.substring.match(/^[\[(](?:feat\.?|ft\.?|featuring) (.+?)[\])]$/i)?.[1];
   else assert.fail('Unsupported participant credit kind');
   assert.equal(named,credit.value,'Credit value must be the literal explicitly named remixer/feature');
   names.add(credit.value);explicit.add(credit.value);
  }
  // A full parenthetic feature is already a literal part of this own bound
  // provider title. Do not split its credit, invent a source kind, or infer aliases.
  literalFeaturesById.set(row.recording_id,new Set([...row.song.matchAll(/\((?:feat\.|ft\.|featuring) ([^()]+)\)/gi)].map(match=>creditText(match[1]))));
  allowedById.set(row.recording_id,names);explicitById.set(row.recording_id,explicit);
 }
 const seen=new Set(),validated=[];
 for(const relation of relations){
  assert.deepEqual(Object.keys(relation).sort(),['artist','song','recordingId','participants'].sort(),'Only a recording-bound participant relationship is supported');
  const original=originals.get(relation.recordingId);assert.ok(original,'Participant recordingId must belong to this own-recording proposal');
  assert.ok(!seen.has(relation.recordingId),'Duplicate participant relationship for one recording');seen.add(relation.recordingId);
  assert.equal(relation.artist,original.row.artist);assert.equal(relation.song,original.row.song);
  assert.equal(relation.recordingId,original.proof.recordingId);
  assert.ok(Array.isArray(relation.participants)&&relation.participants.length);
  assert.equal(new Set(relation.participants).size,relation.participants.length,'Duplicate participant name');
  assert.ok(relation.participants.includes(original.row.artist),'The complete main artist credit must remain present');
  for(const name of relation.participants)assert.ok(typeof name==='string'&&name&&name===name.trim()&&(allowedById.get(relation.recordingId).has(name)||literalFeaturesById.get(relation.recordingId).has(creditText(name))),'Participant must be the full main artist or an exact explicit title credit');
  for(const name of explicitById.get(relation.recordingId))assert.ok(relation.participants.includes(name),'An explicit credited participant cannot be omitted');
  validated.push(structuredClone(relation));
 }
 for(const [id,names]of explicitById)if(names.size)assert.ok(seen.has(id),'Explicit recording credits require their participant relationship');
 return validated;
}
const proposalPath=arg('proposal'),audioPath=arg('audio');
assert.ok(proposalPath&&audioPath,'--proposal=PATH and --audio=PATH required');
const proposal=await read(proposalPath),audio=await read(audioPath),style=proposal.value.style;
assert.match(style,/^[a-z][a-z0-9_]+$/);
await fs.access(path.join(root,'data/runtime-catalog-v1/styles',style+'.json'));
assert.ok(proposal.value.records.length);
assert.equal(audio.value.inputSha256,proposal.sha256);
assert.equal(audio.value.passed,true);assert.equal(audio.value.complete,true);
assert.equal(audio.value.inputStillMatches,true);assert.equal(audio.value.harnessStillMatches,true);
assert.equal(audio.value.rateLimits.length,0);
const evidence=new Map(audio.value.records.map(record=>[record.recordingId,record]));
assert.equal(audio.value.records.length,proposal.value.records.length);
assert.equal(evidence.size,proposal.value.records.length);
const records=new Map(),arrays={identityAliases:[],performerMemberships:[],recordingParticipants:[]},priorCatalogs=[];
for(const name of (arg('prior')||'').split(',').filter(Boolean)){
 const prior=await read(name);assert.equal(prior.value.version,1);assert.equal(prior.value.style,style);
 priorCatalogs.push({file:name,sha256:prior.sha256});
 for(const record of prior.value.records){assert.ok(record.row.recording_id);assert.ok(!records.has(record.row.recording_id));records.set(record.row.recording_id,record);}
 for(const field of Object.keys(arrays)){assert.ok(Array.isArray(prior.value[field]));arrays[field].push(...prior.value[field]);}
}
const newIds=[];
for(const original of proposal.value.records){
 const item=structuredClone(original),{row,proof}=item,check=evidence.get(row.recording_id);
 assert.equal(digest(JSON.stringify(original)),check.approvedRecordHash);
 assert.equal(row.style,style);assert.equal(proof.style,style);
 assert.equal(row.source,'style_depth_reviewed_20261210');
 assert.equal(row.recording_id,proof.recordingId);assert.equal(row.recording_id,`apple_music:${proof.appleTrackId}`);
 assert.equal(row.recording_id,check.recordingId);assert.equal(row.artist,check.artist);assert.equal(row.song,check.title);
 assert.equal(row.source_url,check.recordingUrl);assert.equal(row.preview_url,check.candidateUrl);
 assert.equal(proof.previewUrl,row.preview_url);assert.equal(proof.recordingUrl,row.source_url);
 const url=new URL(row.preview_url);assert.equal(url.origin,'https://audio-ssl.itunes.apple.com');
 assert.ok(!url.username&&!url.password&&!url.search&&!url.hash);
 // Apple still returns own-recording previews on these older CDN directories.
 // Keep the original provider URL and require the same real decode/playback
 // receipt; a directory name alone never establishes availability or identity.
 assert.match(url.pathname,/^\/itunes-assets\/(?:AudioPreview\d*|Music[135])\/v4\/.+\.m4a$/);
 assert.equal(check.http.status,'available_http_decoded');assert.equal(check.http.httpStatus,200);assert.equal(check.http.finalUrl,row.preview_url);
 assert.equal(check.http.decode.succeeded,true);assert.ok(check.http.decode.durationSec>=1&&check.http.decode.durationSec<=95);
 assert.equal(check.browser.status,'played');
 assert.ok(Number.isFinite(check.browser.minimumObservedSeconds)&&check.browser.minimumObservedSeconds>=3);
 const final=check.browser.final;
 assert.ok(Number.isFinite(final.time)&&final.time>=3,'Final native time must establish the claimed progress');
 assert.ok(Number.isFinite(final.playedSeconds)&&final.playedSeconds>=3,'Final native played ranges must establish the claimed progress');
 assert.ok(check.browser.minimumObservedSeconds<=Math.min(final.time,final.playedSeconds)+0.01,'Summary cannot exceed actual native progress');
 for(const field of ['declared','owned','source'])assert.equal(final[field],row.preview_url);
 assert.equal(final.recordingId,row.recording_id);assert.equal(final.artist,row.artist);assert.equal(final.title,row.song);
 assert.equal(final.paused,false);assert.equal(final.muted,false);assert.ok(final.volume>0&&final.ready>=2);assert.ok(!final.error);
 assert.equal(final.audit.clicks.length,1);assert.equal(final.audit.clicks[0].isTrusted,true);assert.equal(final.audit.playCalls,1);
 assert.ok(!records.has(row.recording_id),'A reviewed edition cannot be silently overwritten');
 for(const field of ['bpm','bpm_exact','tempo','tempo_bpm','track_bpm','tempo_profile','bpm_guide']){
  const value=row[field];
  assert.ok(value===undefined||value===null||value===''||
    (['number','string'].includes(typeof value)&&Number.isFinite(Number(value))&&Number(value)===0),
    `New entries keep unknown tempo explicit: ${field}`);
 }
 const exact=proof.bpmExact;
 assert.ok(exact===undefined||exact===null||exact===''||
   (['number','string'].includes(typeof exact)&&Number.isFinite(Number(exact))&&Number(exact)===0),
   'Proof cannot introduce an unmeasured exact tempo');
 const required=[...new Set([...proof.requiredTags,'provider_preview_verified','audio_browser_verified'])];
 assert.ok(required.includes('style_depth_reviewed_20261210')&&required.includes('recording_identity_verified')&&required.includes('bpm_unknown'));
 row.source_tags=[...new Set([...String(row.source_tags).split(';'),...required])].join(';');
 proof.requiredTags=required;proof.checkedAt=audio.value.finishedAt;
 proof.previewCheck={...check.http,browserPlaybackVerified:true};
 proof.browserPlayback={engine:'WebKit',device:'iPhone emulation',scope:'Candidate recording availability; integrated automatic swipe is verified separately.',
  minimumObservedSeconds:check.browser.minimumObservedSeconds,checkedAt:check.browser.finishedAt,
  recordingId:row.recording_id,artist:row.artist,song:row.song,previewUrl:row.preview_url,
  sourceBound:true,muted:false,extraPlayCalls:0,receiptSha256:audio.sha256,approvedInputRecordSha256:check.approvedRecordHash};
 records.set(row.recording_id,item);newIds.push(row.recording_id);
}
const newParticipantRelations=proposalRecordingParticipants(proposal.value);
arrays.recordingParticipants.push(...newParticipantRelations);
for(const field of Object.keys(arrays))arrays[field]=[...new Map(arrays[field].map(value=>[JSON.stringify(value),value])).values()];
const payload={version:1,style,checkedAt:audio.value.finishedAt,records:[...records.values()],...arrays,
 provenance:{newSource:'style_depth_reviewed_20261210',newRecordingIds:newIds,proposalSha256:proposal.sha256,audioReceiptSha256:audio.sha256,priorCatalogs,
  noProviderEquivalenceInferred:true,tempoUnknown:true,integratedSwipeAcceptance:'Separate release validation; this file records real candidate audio availability.'}};
const out=path.join(root,'data/automatic-style-previews',style+'.json');await fs.mkdir(path.dirname(out),{recursive:true});
await fs.writeFile(out,JSON.stringify(payload,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({style,newRecords:newIds.length,newRecordingParticipants:newParticipantRelations.length,priorRecords:records.size-newIds.length,total:records.size,file:path.relative(root,out),sha256:digest(await fs.readFile(out))}));
