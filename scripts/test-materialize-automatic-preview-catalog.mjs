// Serialization regression only. Synthetic receipts below never prove real playback.
// Execute the real writer's unchanged bytes in disposable roots; no app/data/network writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),exec=promisify(execFile),hash=value=>createHash('sha256').update(value).digest('hex');
const writerOverride=process.argv.find(a=>a.startsWith('--writer-source='))?.slice('--writer-source='.length);
const writerPath=path.resolve(root,writerOverride||'scripts/materialize-automatic-preview-catalog.mjs'),source=await fs.readFile(writerPath),temporary=await fs.mkdtemp(path.join(os.tmpdir(),'sonic-materializer-contract-'));
const preview='https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/unit-test/preview.m4a',recording='apple_music:123456789',date='2026-12-10T12:00:00.000Z';
function fixture(){
 const required=['style_depth_reviewed_20261210','recording_identity_verified','publisher_recording_genre_verified','bpm_unknown'];
 const row={style:'psycore',artist:'Synthetic Artist',song:'Synthetic Recording',recording_id:recording,source_url:'https://music.apple.com/us/song/unit-test/123456789',preview_url:preview,source:'style_depth_reviewed_20261210',source_tags:required.join(';')};
 const proof={style:row.style,artist:row.artist,song:row.song,recordingId:recording,appleTrackId:'123456789',recordingUrl:row.source_url,previewUrl:preview,requiredTags:required,bpmExact:0};
 const proposal={version:1,style:row.style,records:[{row,proof,review:{fixture:'synthetic serialization data, not audio evidence'}}]};
 const final={recordingId:recording,artist:row.artist,title:row.song,declared:preview,owned:preview,source:preview,time:3.5,playedSeconds:3.5,paused:false,muted:false,volume:.8,ready:4,error:null,audit:{clicks:[{isTrusted:true,recordingId:recording,source:preview}],playCalls:1}};
 const audio={passed:true,complete:true,inputStillMatches:true,harnessStillMatches:true,rateLimits:[],finishedAt:date,records:[{recordingId:recording,artist:row.artist,title:row.song,recordingUrl:row.source_url,candidateUrl:preview,http:{status:'available_http_decoded',httpStatus:200,finalUrl:preview,bytes:1234,sha256:'a'.repeat(64),decode:{succeeded:true,durationSec:30,decodedBytes:88244}},browser:{status:'played',minimumObservedSeconds:3.4,finishedAt:date,final}}]};
 return{proposal,audio};
}
let passed=0;
function replacePreview(p,a,url){
 p.records[0].row.preview_url=url;p.records[0].proof.previewUrl=url;
 const r=a.records[0];r.candidateUrl=url;r.http.finalUrl=url;
 for(const field of ['declared','owned','source'])r.browser.final[field]=url;
 r.browser.final.audit.clicks[0].source=url;
}
async function run(name,mutate,accepted,verify=()=>{}){
 const dir=path.join(temporary,String(passed)+'-'+name),{proposal,audio}=fixture();
 // Establish input/record bindings after deliberate metadata mutation: negatives
 // must reach semantic validation, not pass merely by detecting stale hashes.
 mutate(proposal,audio);if(proposal.records[0].row.song===proposal.records[0].proof.song&&audio.records[0].browser.final.title==='Synthetic Recording'){audio.records[0].title=proposal.records[0].row.song;audio.records[0].browser.final.title=proposal.records[0].row.song;}const bytes=JSON.stringify(proposal,null,2)+'\n';audio.inputSha256=hash(bytes);audio.records[0].approvedRecordHash=hash(JSON.stringify(proposal.records[0]));
 await fs.mkdir(path.join(dir,'scripts'),{recursive:true});await fs.mkdir(path.join(dir,'data/runtime-catalog-v1/styles'),{recursive:true});
 await fs.writeFile(path.join(dir,'scripts/materialize-automatic-preview-catalog.mjs'),source);await fs.writeFile(path.join(dir,'data/runtime-catalog-v1/styles/psycore.json'),'[]\n');await fs.writeFile(path.join(dir,'proposal.json'),bytes);await fs.writeFile(path.join(dir,'audio.json'),JSON.stringify(audio));
 let result,error;try{result=await exec(process.execPath,[path.join(dir,'scripts/materialize-automatic-preview-catalog.mjs'),'--proposal=proposal.json','--audio=audio.json'],{cwd:dir,timeout:10000,maxBuffer:20000});}catch(e){error=e;}
 const output=path.join(dir,'data/automatic-style-previews/psycore.json');
 if(accepted){assert.ifError(error);const data=JSON.parse(await fs.readFile(output,'utf8'));await verify(data,{proposal,audio,bytes});}
 else{assert.ok(error,'Expected rejection: '+name);assert.equal(error.code,1,name);await assert.rejects(fs.access(output),{code:'ENOENT'},'Rejected fixture must not emit a catalog: '+name);}
 passed++;
}
try{
 await run('valid-bound-candidate',()=>{},true,(data,{proposal,audio,bytes})=>{assert.equal(data.records[0].row.artist,proposal.records[0].row.artist);assert.equal(data.records[0].proof.browserPlayback.previewUrl,preview);assert.equal(data.records[0].proof.browserPlayback.minimumObservedSeconds,3.4);assert.equal(data.provenance.proposalSha256,hash(bytes));assert.equal(data.records[0].proof.previewCheck.sha256,audio.records[0].http.sha256);assert.match(data.records[0].proof.browserPlayback.scope,/integrated automatic swipe is verified separately/);assert.ok(data.records[0].proof.requiredTags.includes('audio_browser_verified'));});
 await run('final-time-zero',(_p,a)=>{a.records[0].browser.final.time=0;},false);
 await run('final-played-zero',(_p,a)=>{a.records[0].browser.final.playedSeconds=0;},false);
 await run('summary-exceeds-native-progress',(_p,a)=>{a.records[0].browser.minimumObservedSeconds=4;},false);
 await run('summary-not-numeric',(_p,a)=>{a.records[0].browser.minimumObservedSeconds='3.4';},false);
 await run('summary-infinity-serializes-null',(_p,a)=>{a.records[0].browser.minimumObservedSeconds=Infinity;},false);
 for(const key of ['bpm','bpm_exact','tempo','tempo_bpm','track_bpm','tempo_profile','bpm_guide'])await run('unproved-'+key,p=>{p.records[0].row[key]=176;},false);
 await run('NaN-tempo-string',p=>{p.records[0].row.bpm='NaN';},false);
 await run('proof-cannot-invent-tempo',p=>{p.records[0].proof.bpmExact=176;},false);
 await run('proof-NaN-string',p=>{p.records[0].proof.bpmExact='NaN';},false);
 await run('unknown-zero-serialized-values',p=>{p.records[0].row.bpm_exact='0';p.records[0].row.tempo=null;p.records[0].row.track_bpm='';p.records[0].proof.bpmExact=0;},true);
 await run('wrong-actual-source',(_p,a)=>{a.records[0].browser.final.source=preview.replace('preview.m4a','wrong.m4a');},false);
 await run('wrong-actual-recording',(_p,a)=>{a.records[0].browser.final.recordingId='apple_music:987654321';},false);
 await run('wrong-visible-title',(_p,a)=>{a.records[0].browser.final.title='Different recording';},false);
 await run('wrong-visible-artist',(_p,a)=>{a.records[0].browser.final.artist='Different artist';},false);
 await run('duplicate-audio-row',(_p,a)=>{a.records.push(structuredClone(a.records[0]));},false);
 for(const directory of ['Music1','Music3','Music5'])await run('legacy-official-'+directory,(p,a)=>replacePreview(p,a,preview.replace('AudioPreview221',directory)),true,data=>assert.ok(data.records[0].proof.browserPlayback.sourceBound));
 for(const [name,url]of [['wrong-CDN','https://audio-ssl.itunes.apple.com.evil.example/itunes-assets/Music1/v4/a/preview.m4a'],['non-preview-path','https://audio-ssl.itunes.apple.com/library/preview.m4a'],['unapproved-directory',preview.replace('AudioPreview221','Music99')],['credentials',preview.replace('https://','https://user:pass@')]])await run(name,(p,a)=>replacePreview(p,a,url),false);
 await run('explicit-named-remixer-preserved',p=>{const r=p.records[0];r.row.song=r.proof.song='Synthetic Recording (Named Remixer Remix)';r.proof.participantCreditSources=[{field:'artistName',value:r.row.artist},{field:'trackName',substring:'(Named Remixer Remix)',value:'Named Remixer',kind:'explicit_named_remixer_credit'}];p.recordingParticipants=[{artist:r.row.artist,song:r.row.song,recordingId:r.row.recording_id,participants:[r.row.artist,'Named Remixer']}];},true,(data,{proposal})=>assert.deepEqual(data.recordingParticipants,proposal.recordingParticipants,'The actual writer must preserve the explicit recording-bound remixer relationship'));
 function credited(p,kind='remixer'){
  const r=p.records[0],feature=kind==='feature',name=feature?'Named Feature':'Named Remixer',substring=feature?'(feat. '+name+')':'('+name+' Remix)';
  r.row.song=r.proof.song='Synthetic Recording '+substring;
  r.proof.participantCreditSources=[{field:'artistName',value:r.row.artist},{field:'trackName',substring,value:name,kind:feature?'explicit_feature_credit':'explicit_named_remixer_credit'}];
  p.recordingParticipants=[{artist:r.row.artist,song:r.row.song,recordingId:r.row.recording_id,participants:[r.row.artist,name]}];
 }
 await run('explicit-feature-preserved',p=>credited(p,'feature'),true,(data,{proposal})=>assert.deepEqual(data.recordingParticipants,proposal.recordingParticipants));
 await run('full-main-credit-preserved',p=>{p.recordingParticipants=[{artist:p.records[0].row.artist,song:p.records[0].row.song,recordingId:recording,participants:[p.records[0].row.artist]}];},true,(data,{proposal})=>assert.deepEqual(data.recordingParticipants,proposal.recordingParticipants));
 function literalFeature(p,marker='feat.',credit='Full Feature Credit'){
  const r=p.records[0];r.row.song=r.proof.song='Synthetic Recording ('+marker+' '+credit+')';delete r.proof.participantCreditSources;
  p.recordingParticipants=[{artist:r.row.artist,song:r.row.song,recordingId:r.row.recording_id,participants:[r.row.artist,credit]}];
 }
 for(const marker of ['feat.','ft.','featuring'])await run('literal-parenthetic-'+marker,p=>literalFeature(p,marker),true,(data,{proposal})=>{assert.deepEqual(data.recordingParticipants,proposal.recordingParticipants);assert.equal(Object.hasOwn(data.records[0].proof,'participantCreditSources'),false,'Do not invent a missing proof-source declaration');});
 for(const[name,alter]of [
  ['partial-feature-Sub',p=>p.recordingParticipants[0].participants[1]='Full'],
  ['partial-feature-Focus',p=>p.recordingParticipants[0].participants[1]='Credit'],
  ['forged-feature-name',p=>p.recordingParticipants[0].participants[1]='Invented Feature'],
  ['feature-outside-parentheses',p=>{const r=p.records[0];r.row.song=r.proof.song='Synthetic Recording feat. Full Feature Credit';p.recordingParticipants[0].song=r.row.song;}],
  ['feature-group-cannot-be-split',p=>{literalFeature(p,'feat.','First & Second');p.recordingParticipants[0].participants=['Synthetic Artist','First','Second'];}],
  ['feature-not-identity-bound',p=>p.records[0].proof.recordingId='apple_music:999']
 ])await run(name,p=>{literalFeature(p);alter(p);},false);
 function titleCredit(proposal, substring, kind, name) {
  const record=proposal.records[0];
  record.row.song=record.proof.song='Fixture track '+substring;
  record.proof.participantCreditSources=[{field:'trackName',value:name,kind,substring}];
  proposal.recordingParticipants=[{artist:record.row.artist,song:record.row.song,recordingId:record.row.recording_id,participants:[record.row.artist,name]}];
 }
 for(const [substring,name] of [['(Named Artist Radio Edit)','Named Artist'],['[Named Artist Classic Club Remix]','Named Artist'],['(First & Second Mix)','First & Second']]){
  await run('named-version-'+substring,proposal=>titleCredit(proposal,substring,'explicit_named_version_credit',name),true);
 }
 await run('wrong-version-name',p=>titleCredit(p,'(Named Artist Radio Edit)','explicit_named_version_credit','Named Artist Radio'),false);
 await run('inline-with-collaborator',p=>titleCredit(p,'w/Tay','inline_with_credit','Tay'),true);
 await run('inline-partial-collaborator',p=>titleCredit(p,'w/Taylor','inline_with_credit','Tay'),false);
 const participantNegatives=[
  ['proof-artist-not-row',p=>p.records[0].proof.artist='Another credit'],
  ['proof-title-not-row',p=>p.records[0].proof.song='Another remix'],
  ['mismatched-credit-brackets',p=>{p.records[0].row.song=p.records[0].proof.song='Synthetic Recording (Named Remixer Remix]';p.records[0].proof.participantCreditSources[1].substring='(Named Remixer Remix]';p.recordingParticipants[0].song=p.records[0].row.song;}],
  ['unknown-recording-ID',p=>p.recordingParticipants[0].recordingId='apple_music:999'],
  ['changed-relation-artist',p=>p.recordingParticipants[0].artist='Another artist'],
  ['changed-relation-title',p=>p.recordingParticipants[0].song='Another mix'],
  ['invented-natural-person',p=>p.recordingParticipants[0].participants.push('Invented real identity')],
  ['partial-main-credit',p=>p.recordingParticipants[0].participants[0]='Synthetic'],
  ['missing-main-credit',p=>p.recordingParticipants[0].participants.shift()],
  ['missing-explicit-remixer',p=>p.recordingParticipants[0].participants.pop()],
  ['missing-relation-for-explicit-credit',p=>p.recordingParticipants=[]],
  ['duplicate-relation',p=>p.recordingParticipants.push(structuredClone(p.recordingParticipants[0]))],
  ['duplicate-name',p=>p.recordingParticipants[0].participants.push('Named Remixer')],
  ['credit-field-album-not-track',p=>p.records[0].proof.participantCreditSources[1].field='collectionName'],
  ['credit-kind-unsourced',p=>p.records[0].proof.participantCreditSources[1].kind='inferred_group_member'],
  ['substring-not-in-title',p=>p.records[0].proof.participantCreditSources[1].substring='(Other Remix)'],
  ['nonliteral-credit-value',p=>p.records[0].proof.participantCreditSources[1].value='named remixer'],
  ['substring-false-remixer-name',p=>{p.records[0].proof.participantCreditSources[1].value='Remix';p.recordingParticipants[0].participants[1]='Remix';}],
  ['feature-kind-on-remix',p=>p.records[0].proof.participantCreditSources[1].kind='explicit_feature_credit'],
  ['main-credit-does-not-match-provider',p=>p.records[0].proof.participantCreditSources[0].value='Other main artist'],
  ['relation-extra-alias-field',p=>p.recordingParticipants[0].canonicalArtist='Invented alias'],
  ['new-unreviewed-alias',p=>p.identityAliases=[{artist:'Synthetic Artist',canonicalArtist:'Invented person'}]],
  ['new-unreviewed-membership',p=>p.performerMemberships=[{artist:'Synthetic Artist',member:'Invented person'}]],
  ['whitespace-participant',p=>p.recordingParticipants[0].participants[1]=' Named Remixer '],
  ['participants-not-array',p=>p.recordingParticipants[0].participants='Named Remixer'],
  ['relations-not-array',p=>p.recordingParticipants={}]
 ];
 for(const[name,alter]of participantNegatives)await run(name,p=>{credited(p);alter(p);},false);
 let realEvidence=null;
 const realIndex=process.argv.find(a=>a.startsWith('--real-evidence-index='))?.slice('--real-evidence-index='.length);
 if(realIndex){
  const indexPath=path.resolve(root,realIndex),indexBytes=await fs.readFile(indexPath),index=JSON.parse(indexBytes);assert.equal(index.styles.length,37);assert.equal(index.newRecords,398);
  const targets=new Map([['apple_music:523968417','BeatNik'],['apple_music:1847054812','Pablo Dread'],['apple_music:1847054818','Sinistarr'],['apple_music:1473097091','Dominik Musiolik'],['apple_music:1053237188','C4N']]);
  const actualCases=[],publishedBefore=[],inputHashes={[path.relative(root,indexPath)]:hash(indexBytes)};let ownRecords=0,priorRecords=0,newRelations=0,oldRelations=0,oldAliases=0,oldMembers=0;
  const discovery=createRequire(import.meta.url)('../discovery-experience.js');
  for(const entry of index.styles){
   const proposalPath=path.resolve(root,entry.proposalPath),audioPath=path.resolve(root,entry.audioReceiptPath),pubPath=path.resolve(root,entry.file);
   const proposalBytes=await fs.readFile(proposalPath),audioBytes=await fs.readFile(audioPath),publishedBytes=await fs.readFile(pubPath),proposal=JSON.parse(proposalBytes),published=JSON.parse(publishedBytes);
   assert.equal(hash(proposalBytes),entry.proposalSha256);assert.equal(hash(audioBytes),entry.audioReceiptSha256);assert.equal(proposal.style,entry.style);
   for(const[file,bytes]of [[proposalPath,proposalBytes],[audioPath,audioBytes],[pubPath,publishedBytes]])inputHashes[path.relative(root,file)]=hash(bytes);
   publishedBefore.push([pubPath,hash(publishedBytes)]);
   const priorFiles=[];let expectedPriorRecords=[],expectedPrior={identityAliases:[],performerMemberships:[],recordingParticipants:[]};
   for(const prior of published.provenance.priorCatalogs){const file=path.resolve(root,prior.file),bytes=await fs.readFile(file);assert.equal(hash(bytes),prior.sha256);inputHashes[path.relative(root,file)]=hash(bytes);const payload=JSON.parse(bytes);priorFiles.push(file);expectedPriorRecords.push(...payload.records);for(const field of Object.keys(expectedPrior))expectedPrior[field].push(...payload[field]);}
   const dir=path.join(temporary,'real-'+entry.style);await fs.mkdir(path.join(dir,'scripts'),{recursive:true});await fs.mkdir(path.join(dir,'data/runtime-catalog-v1/styles'),{recursive:true});await fs.writeFile(path.join(dir,'scripts/materialize-automatic-preview-catalog.mjs'),source);await fs.writeFile(path.join(dir,'data/runtime-catalog-v1/styles',entry.style+'.json'),'[]\n');
   const command=[path.join(dir,'scripts/materialize-automatic-preview-catalog.mjs'),'--proposal='+proposalPath,'--audio='+audioPath];if(priorFiles.length)command.push('--prior='+priorFiles.join(','));
   await exec(process.execPath,command,{cwd:dir,timeout:15000,maxBuffer:20000});const output=JSON.parse(await fs.readFile(path.join(dir,'data/automatic-style-previews',entry.style+'.json')));
   // All original168 row/proof objects and all old identity relationships survive unchanged.
   assert.deepEqual(output.records,published.records,'Participant repair cannot alter any existing or newly approved row/proof');
   assert.deepEqual(output.records.slice(0,expectedPriorRecords.length),expectedPriorRecords);
   for(const field of ['identityAliases','performerMemberships'])assert.deepEqual(output[field],published[field]);
   const dedup=values=>[...new Map(values.map(v=>[JSON.stringify(v),v])).values()];
   assert.deepEqual(output.recordingParticipants,dedup([...expectedPrior.recordingParticipants,...(proposal.recordingParticipants||[])]),'Every proposal relationship must be emitted, preserving the old union');
   ownRecords+=proposal.records.length;priorRecords+=expectedPriorRecords.length;newRelations+=(proposal.recordingParticipants||[]).length;oldRelations+=expectedPrior.recordingParticipants.length;oldAliases+=expectedPrior.identityAliases.length;oldMembers+=expectedPrior.performerMemberships.length;
   if(!proposal.records.some(r=>targets.has(r.row.recording_id)))continue;
   const c=createAppRuntimeTestContext();c.window.SonicDiscoveryExperience=discovery;c.window.location.protocol='http:';c.document.documentElement.dataset.webAudience='true';c.saveDynamicCatalogCache=()=>{};c.saveProgress=()=>{};c.currentAuthUser={mode:'guest',username:'Offline materializer participant regression'};
   c.fetch=async()=>{throw Error('Provider requests forbidden');};const rows=c.registerReviewedStyleCatalog(entry.style,output);c.mergeExternalDatasetRows(rows,'dataset_local_runtime_'+entry.style);
   for(const r of proposal.records){const remixer=targets.get(r.row.recording_id);if(!remixer)continue;const t=c.styleScopedEligibleTracks({style:entry.style,bpm:''}).find(t=>c.catalogTrackRecordingIds(t).includes(r.row.recording_id));assert.ok(t,'Real approved recording must enter its strict own-style pool');
    assert.ok([...c.reviewedCatalogArtistKeys(t)].includes(c.artistMatchKey(remixer)),'Actual SDE/app participant expansion must include the named remixer');
    assert.equal(c.artistSetHasTrackMatch(new Set(c.artistMatchingKeys(remixer)),t),true,'A previously known remixer must exclude this actual recording');
    c.markRecommendationPresented(t);assert.ok(c.seenArtistsMemory.has(c.artistMatchKey(remixer)),'Real presentation history must retain the explicit remixer');
    assert.equal(c.artistSetHasTrackMatch(c.buildGlobalArtistExclusionSet(),{artist:remixer}),true,'Global musical-artist gate must exclude the remixer after delivery');
    c.document.documentElement.dataset.sonicNativeApp='true';assert.equal(c.isTrackEligibleForRecommendation(t),false,'Participant repair does not enable new web-only recordings on native');delete c.document.documentElement.dataset.sonicNativeApp;
    actualCases.push({recordingId:r.row.recording_id,artist:r.row.artist,song:r.row.song,remixer,participantKey:c.artistMatchKey(remixer),historyBlocked:true,nativeDenied:true});
   }
  }
  assert.equal(ownRecords,398);assert.equal(priorRecords,168);assert.equal(actualCases.length,5);assert.equal(new Set(actualCases.map(r=>r.recordingId)).size,5);
  for(const[file,digest]of Object.entries(inputHashes))assert.equal(hash(await fs.readFile(path.resolve(root,file))),digest,'Read-only evidence changed during test');
  for(const[file,digest]of publishedBefore)assert.equal(hash(await fs.readFile(file)),digest,'Actual published pack must never be written by this test');
  realEvidence={indexSha256:hash(indexBytes),ownRecords,priorRecords,newRelations,oldRelations,oldAliases,oldMembers,actualCases,inputHashes,networkRequests:0,mediaLoads:0,realAppDataWrites:0};
 }
 assert.equal(hash(await fs.readFile(writerPath)),hash(source),'Writer changed during serialization regression');
 console.log(JSON.stringify({passed:true,serializationControls:passed,writerSourceSha256:hash(source),realEvidence,networkRequests:0,mediaLoads:0,realAppDataWrites:0,scope:'Serialization tests use synthetic receipts only. Optional real-evidence mode reuses exact already collected metadata/audio receipts in disposable roots and actual app/SDE history gates; it is not new playback verification.'}));
}finally{await fs.rm(temporary,{recursive:true,force:true});}
