import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importPriorPhase} from './lib/recording-audit-prior-phase.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex'),copy=value=>JSON.parse(JSON.stringify(value));
const expectedHarnessHash='9'.repeat(64),sourceHashes={'app.js':'a'.repeat(64),'data/style.json':'b'.repeat(64)};
const configuration={engineNames:['chromium','webkit'],minimumSeconds:1,caseMs:18000,readOnlyLookups:false,disabledProviders:['deezer']};
const fullPlan=Array.from({length:5},(_,index)=>{const row={style:'house',artist:'Fixture Artist '+index,song:'Fixture Recording '+index,recording_id:'apple_music:'+(index+1),preview_url:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/test'+index+'.m4a',cover_art_url:'https://is1-ssl.mzstatic.com/fixture'+index+'.jpg'};return{row,caseKey:'fixture:'+index,rowHash:hash(JSON.stringify(row)),recordingIds:[row.recording_id],catalogPath:'data/style.json',publishedPreview:row.preview_url};});
const serializedPlan=fullPlan.map(p=>({caseKey:p.caseKey,rowHash:p.rowHash,style:p.row.style,artist:p.row.artist,title:p.row.song,recordingIds:p.recordingIds,previewUrl:p.row.preview_url,coverArtUrl:p.row.cover_art_url,catalogPath:p.catalogPath}));
const prior={schemaVersion:1,runId:'prior-run',identityHash:'c'.repeat(64),origin:'http://127.0.0.1:8798',sha:'d'.repeat(40),build:'fixture-build',harnessHash:expectedHarnessHash,sourceHashes,configuration,plan:serializedPlan,
 provenance:{verificationStarted:true,verificationFinished:false,startSourceHashes:sourceHashes},attempts:[],pageErrors:[{message:'prior fixture JS error retained'}],blockedWrites:{'POST fixture':3},providerRateLimits:[],sourceMode:'working-tree'};
const current={origin:prior.origin,sha:prior.sha,build:prior.build,sourceHashes:copy(sourceHashes),configuration:copy(configuration),plan:copy(fullPlan)};
const at=index=>'2026-12-09T12:00:'+String(index).padStart(2,'0')+'.000Z';
const started=(index,number=1)=>({type:'case_started',runId:prior.runId,at:at(index*3),engine:'chromium',caseKey:fullPlan[index].caseKey,rowHash:fullPlan[index].rowHash,attemptNumber:number});
const attempt=(index,status,number=1)=>({runId:prior.runId,engine:'chromium',caseKey:fullPlan[index].caseKey,rowHash:fullPlan[index].rowHash,attemptNumber:number,phase:number===1?'first-pass':'retry',startedAt:at(index*3),style:'house',artist:fullPlan[index].row.artist,title:fullPlan[index].row.song,recordingIds:fullPlan[index].recordingIds,recordingId:fullPlan[index].recordingIds[0],status,reason:status==='failed'?'fixture_first_failure':status==='gated'?'fixture_gate':status==='unavailable'?'fixture_disabled_provider':null,evidence:{source:fullPlan[index].publishedPreview,seconds:1.1}});
const finished=result=>({type:'case_finished',runId:prior.runId,at:result.startedAt,result});
const records=[{type:'asset_verification',runId:prior.runId,phase:'start',at:at(0),sourceHashes},{type:'run_started',runId:prior.runId,identityHash:prior.identityHash,at:at(0)},
 started(0),finished(attempt(0,'failed')),started(0,2),finished(attempt(0,'played',2)),started(1),finished(attempt(1,'unavailable')),started(2),finished(attempt(2,'gated')),started(3),finished(attempt(3,'failed')),started(4),
 {type:'provider_rate_limit',runId:prior.runId,at:at(20),value:{key:'metadata.example.test',host:'metadata.example.test',status:429,retryAt:null}},
 {type:'interruption_requested',runId:prior.runId,at:at(21),signal:'SIGINT'}];
const journal=list=>list.map(value=>JSON.stringify(value)).join('\n')+'\n';
let playedCalls=0,unavailableCalls=0;
const validators={validatePlayed:async(a,p)=>{playedCalls++;return{passed:a.evidence?.source===p.publishedPreview&&a.evidence.seconds>=configuration.minimumSeconds};},validateUnavailable:async a=>{unavailableCalls++;return a.reason==='fixture_disabled_provider';}};
const input=(report=prior,list=records,contract=current)=>({reportBytes:Buffer.from(JSON.stringify(report)),journalText:journal(list),expectedHarnessHash,current:contract,...validators});
const imported=await importPriorPhase(input());
assert.equal(imported.attempts.length,6);assert.equal(imported.reusableAttempts.length,2);assert.equal(playedCalls,1);assert.equal(unavailableCalls,1);
assert.equal(imported.provenance.checkpointAttempts,0);assert.equal(imported.provenance.journalFinishedAttempts,5);
assert.equal(imported.provenance.unfinished.length,1);assert.equal(imported.attempts.find(a=>a.caseKey==='fixture:4').status,'interrupted');
assert.equal(imported.attempts.find(a=>a.caseKey==='fixture:0'&&a.attemptNumber===1).reason,'fixture_first_failure');
assert.equal(imported.provenance.firstFailures.find(a=>a.caseKey==='fixture:0').status,'failed');
assert.ok(imported.attempts.every(a=>a.runId===prior.runId&&a.priorPhaseProvenance.priorHarnessHash===expectedHarnessHash));
assert.deepEqual(imported.pageErrors,prior.pageErrors);assert.deepEqual(imported.blockedWrites,prior.blockedWrites);assert.equal(imported.providerRateLimits[0].retryAt,null);
assert.equal(imported.provenance.priorReportSHA256,hash(Buffer.from(JSON.stringify(prior))));assert.equal(imported.provenance.priorJournalSHA256,hash(journal(records)));
assert.equal(imported.provenance.priorVerificationFinished,false);
// Defensive copies prevent imported diagnostics/evidence from mutating inputs.
imported.pageErrors[0].message='changed';assert.equal(prior.pageErrors[0].message,'prior fixture JS error retained');
const reject=async(value,pattern)=>assert.rejects(()=>importPriorPhase(value),pattern);
await reject({...input(),expectedHarnessHash:undefined},/explicit expected/);
await reject({...input(),expectedHarnessHash:'8'.repeat(64)},/harness hash differs/);
for(const [field,value]of[['origin','https://different.test'],['sha','e'.repeat(40)],['build','other-build']]){const c=copy(current);c[field]=value;await reject(input(prior,records,c),new RegExp(field+' differs'));}
const changedSource=copy(current);changedSource.sourceHashes['app.js']='f'.repeat(64);await reject(input(prior,records,changedSource),/sourceHashes differ/);
for(const [field,value]of[['engineNames',['webkit','chromium']],['minimumSeconds',1.2],['caseMs',20000],['readOnlyLookups',true],['disabledProviders',[]]]){const c=copy(current);c.configuration[field]=value;await reject(input(prior,records,c),new RegExp('configuration.'+field+' differs'));}
for(const field of['artist','song','preview_url','cover_art_url']){const c=copy(current);c.plan[0].row[field]='tampered';await reject(input(prior,records,c),/current raw row hash differs/);}
const changedPlan=copy(current);changedPlan.plan[0].catalogPath='data/other.json';await reject(input(prior,records,changedPlan),/raw plan identity/);
const changedIDs=copy(current);changedIDs.plan[0].recordingIds=['apple_music:999'];await reject(input(prior,records,changedIDs),/raw plan identity/);
const notVerified=copy(prior);notVerified.provenance.verificationStarted=false;await reject(input(notVerified),/verificationStarted/);
const badStartHashes=copy(prior);badStartHashes.provenance.startSourceHashes['app.js']='f'.repeat(64);await reject(input(badStartHashes),/sourceHashes differ|startSourceHashes/);
const unverifiedRun=copy(records);unverifiedRun.push({type:'run_started',runId:'unverified-run',identityHash:prior.identityHash,at:at(25)},{...started(4,2),runId:'unverified-run'});await reject(input(prior,unverifiedRun),/no source-bound asset verification/);
const wrongRun=copy(records);wrongRun[1].identityHash='f'.repeat(64);await reject(input(prior,wrongRun),/journal run identity/);
const wrongEngine=copy(records);wrongEngine[3].result.engine='firefox';await reject(input(prior,wrongEngine),/engine differs/);
const wrongCase=copy(records);wrongCase[3].result.rowHash='f'.repeat(64);await reject(input(prior,wrongCase),/row hash differs/);
const wrongID=copy(records);wrongID[5].result.recordingIds=['apple_music:999'];await reject(input(prior,wrongID),/recording IDs differ/);
await reject({...input(),validatePlayed:()=>false},/played evidence did not revalidate/);
await reject({...input(),validatePlayed:()=>({passed:false})},/played evidence did not revalidate/);
await reject({...input(),validatePlayed:()=>({truthy:true})},/played evidence did not revalidate/);
await reject({...input(),validateUnavailable:()=>false},/unavailable evidence did not revalidate/);
await reject({...input(),validatePlayed:undefined},/both evidence validators/);
await reject({...input(),journalText:journal(records)+'{broken}\n'},/invalid complete journal line/);
const partial=await importPriorPhase({...input(),journalText:journal(records)+'{"type":"case_fini'});assert.ok(partial.provenance.incompleteJournalTail);assert.equal(partial.provenance.incompleteJournalTail.preservedWithoutRewrite,true);assert.equal(partial.attempts.length,6);
const noNewline=await importPriorPhase({...input(),journalText:journal(records).trimEnd()});assert.equal(noNewline.provenance.missingFinalNewline,true);
const checkpoint=copy(prior);checkpoint.attempts=[copy(records[5].result)];assert.equal((await importPriorPhase(input(checkpoint))).attempts.length,6);
const contradiction=copy(prior);contradiction.attempts=[{...copy(records[5].result),reason:'contradictory'}];await reject(input(contradiction),/checkpoint and journal/);
const orphan=records.filter(r=>!(r.type==='case_started'&&r.caseKey==='fixture:0'&&r.attemptNumber===1));await reject(input(prior,orphan),/no matching started/);
const reversedSourceKeys=copy(current);reversedSourceKeys.sourceHashes=Object.fromEntries(Object.entries(reversedSourceKeys.sourceHashes).reverse());assert.equal((await importPriorPhase(input(prior,records,reversedSourceKeys))).attempts.length,6);
console.log(JSON.stringify({passed:true,scope:'Pure synthetic offline prior-phase importer tests; no provider/browser/audio requests or current-release coverage',importedAttempts:6,reusable:2,unfinishedRecovered:1,firstFailurePreserved:true,changedAppSourceRejected:true,checkpointZeroJournalAuthoritative:true}));
