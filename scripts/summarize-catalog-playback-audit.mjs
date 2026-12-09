#!/usr/bin/env node
// Offline consolidation only. Reports/journals are inputs, never playback or
// provider requests. An absent case is an error, not an invented pending case.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {assessRecordingEvidence,assessEmbeddedEvidence,assessArtwork,disabledProviderPreflight,recordingIdsForRow} from './verify-reviewed-genre-recordings.mjs';
import {supplementEntry,supplementPreflight,assessSupplementNative,assessSupplementEmbedded,assessSupplementArtwork} from './catalog-audit-extras-evidence.mjs';
import {validateReviewedWebGenreCatalog} from './web-genre-catalog-validation.mjs';
import {compactRow} from './build-runtime-catalog.mjs';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const digest=value=>createHash('sha256').update(value).digest('hex');
const fail=(ok,message)=>{if(!ok)throw new Error('Playback summary refused: '+message);};
const hashRE=/^[a-f0-9]{64}$/;
const statuses=['played','gated','unavailable','failed','interrupted','pending'];
const assessedStatuses=new Set(['played','gated','unavailable','failed']);
const counts=()=>Object.fromEntries(statuses.map(status=>[status,0]));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const keyOf=(engine,caseKey)=>engine+'|'+caseKey;
const attemptKey=a=>keyOf(a.engine,a.caseKey)+'|'+a.attemptNumber;
// The live harness keeps HTTP receipt arrays by reference; a later response can
// append diagnostics. They are not used by its pure acceptance predicates.
function stableAttempt(value){if(Array.isArray(value))return value.map(stableAttempt);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>key!=='httpEvidence').map(([key,v])=>[key,stableAttempt(v)]));return value;}
const attemptFingerprint=a=>digest(JSON.stringify(canonical(stableAttempt(a))));
const asDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
function blockKey(event){const url=new URL(event.url);return`${event.method} ${url.origin}${url.pathname} ${event.policy.reason}`;}

export function createJournalLedger(){return{runs:new Map(),startHashes:new Map(),endHashes:new Map(),finishedRuns:new Map(),attempts:new Map(),started:new Map(),blockedLookups:{},blockedGETs:0,blockedPOSTs:0,lineCount:0,firstFailures:[],priorPhaseEvents:0,identityHashes:new Set()};}
export function addJournalEvent(ledger,event){
 fail(event&&typeof event==='object'&&typeof event.type==='string','invalid JSONL event');ledger.lineCount++;
 if(/prior_phase|imported_phase/.test(event.type))ledger.priorPhaseEvents++;
 if(event.type==='run_started'){fail(typeof event.runId==='string'&&hashRE.test(event.identityHash||''),'run_started provenance missing');if(ledger.runs.has(event.runId))fail(ledger.runs.get(event.runId)===event.identityHash,'conflicting run_started');ledger.runs.set(event.runId,event.identityHash);ledger.identityHashes.add(event.identityHash);}
 if(event.type==='asset_verification'){fail(event.sourceHashes&&typeof event.sourceHashes==='object','asset-verification hashes missing');if(event.phase==='start')ledger.startHashes.set(event.runId,event.sourceHashes);else if(event.phase==='end')ledger.endHashes.set(event.runId,event.sourceHashes);}
 if(event.type==='run_finished')ledger.finishedRuns.set(event.runId,event);
 if(event.type==='case_started'){const key=attemptKey(event);fail(!ledger.started.has(key),'duplicate case_started attempt');ledger.started.set(key,{runId:event.runId,rowHash:event.rowHash,at:event.at});}
 if(event.type==='case_finished'){const a=event.result;fail(a&&typeof a==='object','case_finished result missing');const key=attemptKey(a);fail(!ledger.attempts.has(key),'duplicate finished attempt');fail(!a.runId||a.runId===event.runId,'nested attempt runId differs');ledger.attempts.set(key,{runId:event.runId,rowHash:a.rowHash,fingerprint:attemptFingerprint(a)});}
 if(event.type==='request_blocked_by_audit_policy'){fail(['GET','POST','HEAD','OPTIONS'].includes(event.method)&&event.policy?.blocked===true&&event.policy.reason,'invalid blocked-request receipt');const key=blockKey(event);ledger.blockedLookups[key]=(ledger.blockedLookups[key]||0)+1;if(event.method==='GET')ledger.blockedGETs++;if(event.method==='POST')ledger.blockedPOSTs++;}
 return ledger;
}
export function journalLedgerFromText(text){fail(typeof text==='string'&&text.endsWith('\n'),'finished journal must end with a complete newline');const ledger=createJournalLedger();for(const[lineIndex,line]of text.split('\n').entries()){if(!line.trim())continue;let event;try{event=JSON.parse(line);}catch{throw new Error('Playback summary refused: invalid JSONL line '+(lineIndex+1));}addJournalEvent(ledger,event);}ledger.sha256=digest(text);ledger.bytes=Buffer.byteLength(text);return ledger;}
async function journalLedgerFromFile(file){const ledger=createJournalLedger(),hasher=createHash('sha256');let bytes=0,lastByte=null;const stream=createReadStream(file);stream.on('data',chunk=>{hasher.update(chunk);bytes+=chunk.length;lastByte=chunk.at(-1);});const lines=readline.createInterface({input:stream,crlfDelay:Infinity});for await(const line of lines){if(!line.trim())continue;let event;try{event=JSON.parse(line);}catch{throw new Error('Playback summary refused: invalid complete journal JSON');}addJournalEvent(ledger,event);}fail(lastByte===10,'finished journal must end with a complete newline');ledger.sha256=hasher.digest('hex');ledger.bytes=bytes;return ledger;}
function validateFinished(report,label){
 fail(report?.schemaVersion===1,label+' schema missing');fail(report.provenance?.verificationStarted===true&&report.provenance?.verificationFinished===true,label+' has not finished source verification');
 fail(asDate(report.finishedAt),label+' final finishedAt missing');fail(!report.error,label+' has a fatal run error');fail(!report.interrupted,label+' ended interrupted');
 fail(report.sourceHashes&&Object.keys(report.sourceHashes).length>0&&Object.values(report.sourceHashes).every(h=>hashRE.test(h)),label+' source hashes invalid');
 fail(same(report.provenance.startSourceHashes,report.sourceHashes)&&same(report.provenance.endSourceHashes,report.sourceHashes),label+' start/end hashes differ');
 fail(report.requestPolicy?.version>=2&&report.requestPolicy.metadataGETAndPOSTControlled===true,label+' lacks GET/POST metadata policy evidence');
 fail(hashRE.test(report.harnessHash||'')&&hashRE.test(report.identityHash||'')&&report.runId,label+' harness/run identity missing');
 fail(report.harnessHash!=='9972d90d778a5dc9f5eb6333316e60941cc35eabd0ca20cdba231dbd2e0c7575',label+' is the historical phase1 harness');
 fail(!report.priorPhases?.length&&!report.provenance.priorPhases?.length,label+' includes historical imported phases');
 fail(Array.isArray(report.plan)&&Array.isArray(report.attempts)&&Array.isArray(report.assetErrors)&&Array.isArray(report.pageErrors),label+' required result containers missing');
}
function validateJournal(report,ledger,label){
 fail(ledger&&hashRE.test(ledger.sha256||'')&&ledger.lineCount>0,label+' matching JSONL ledger missing');
 fail(ledger.priorPhaseEvents===0,label+' JSONL contains a historical phase import');
 fail([...ledger.identityHashes].every(id=>id===report.identityHash),label+' JSONL run identity differs');
 fail(ledger.runs.get(report.runId)===report.identityHash,label+' final run missing from journal');
 fail(same(ledger.startHashes.get(report.runId),report.sourceHashes)&&same(ledger.endHashes.get(report.runId),report.sourceHashes),label+' journal final-run asset hashes differ');
 const ended=ledger.finishedRuns.get(report.runId);fail(ended&&!ended.interrupted,label+' has no completed run_finished receipt');
 fail(same(report.blockedLookups||{},ledger.blockedLookups),label+' GET/POST blocking counters have no matching JSONL log');
 fail((report.requestPolicy.researchPolicyEvidence||[]).every(v=>v.provider&&hashRE.test(v.sha256||'')&&typeof v.paused==='boolean'),label+' pause provenance invalid');
 return{journalSHA256:ledger.sha256,journalBytes:ledger.bytes,runCount:ledger.runs.size,blockedMetadataGETs:ledger.blockedGETs,blockedMetadataPOSTs:ledger.blockedPOSTs,blockedLookups:ledger.blockedLookups,totalAllowedGETs:'not_measured_by_this_harness'};
}
function planIdentity(p,kind){return{caseKey:p.caseKey,style:p.style,rowHash:p.rowHash,recordingIds:p.recordingIds,artist:p.artist,title:p.title,catalogPath:p.catalogPath,identityEvidence:p.identityEvidence,kind};}
function proveAttempt(attempt,p,entry,kind,report){
 if(attempt.status==='unavailable'){const result=kind==='raw'?disabledProviderPreflight(entry,report.configuration.disabledProviders,Date.parse(attempt.startedAt)):supplementPreflight(entry,report.configuration.disabledProviders);fail(result?.status==='unavailable'&&result.reason===attempt.reason&&attempt.browserAttempted===false,'unavailable preflight does not revalidate for '+attempt.caseKey);}
 let audioVerified=false,cover={status:'unobserved',passed:false},proofBound=false;
 if(attempt.status==='played'){
  fail(attempt.browserAttempted===true,'played case has no real UI attempt');
  const minimum=report.configuration.minimumSeconds;
  const result=kind==='raw'?(attempt.playback?assessEmbeddedEvidence(entry,attempt.final,attempt.playback,minimum):assessRecordingEvidence(entry,attempt.final,attempt.baseline,minimum)):(attempt.playback?assessSupplementEmbedded(entry,attempt.final,attempt.playback,minimum):assessSupplementNative(entry,attempt.final,attempt.baseline,minimum,report.configuration.disabledProviders,report.origin));
  fail(result?.passed===true,'played evidence does not revalidate for '+attempt.caseKey+': '+result?.reason);audioVerified=true;
  cover=kind==='raw'?assessArtwork(entry,attempt.final?.cover):assessSupplementArtwork(entry,attempt.final?.cover);
  proofBound=entry.independentProofVerified===true&&Boolean(entry.proof?.recordingId)&&attempt.final?.proofId===entry.proof.recordingId;
 }
 const identity=proofBound?'independent_reviewed_recording_proof_bound':audioVerified&&(entry.recordingIds||[]).length?'declared_provider_ID_bound_not_upstream_identity_rechecked':audioVerified?'published_snapshot_only_no_independent_identity':'unobserved_or_unaccepted';
 return{audioVerified,cover,proofBound,identity};
}
const defaultCounts={build:'20261209genredepth2',engines:['chromium','webkit'],rawRows:11893,supplementRows:569,unionRows:12462,styleCount:204,newGenreRows:1725,newGenreStyleCount:24};

// expected is parameterized for SMALL OFFLINE FIXTURES ONLY. The CLI below fixes
// the production totals and derives actual style/group/proof inputs by hashes.
export function summarizeCatalogPlaybackAudit({raw,supplement,rawJournal,supplementJournal,rawEntries,supplementEntries},expected={}){
 const contract={...defaultCounts,...expected};
 validateFinished(raw,'raw');validateFinished(supplement,'supplement');
 fail(raw.build===contract.build&&supplement.build===contract.build,'build is not '+contract.build);
 fail(raw.origin===supplement.origin&&raw.sha===supplement.sha,'raw/supplement origin or source SHA differs');
 fail(raw.runId!==supplement.runId,'raw/supplement run IDs collide');
 for(const report of[raw,supplement]){
  fail(same(report.configuration?.engineNames,contract.engines),'both engines in the expected order are required');
  fail(Number.isFinite(report.configuration.minimumSeconds)&&report.configuration.minimumSeconds>=1,'minimum playback threshold is below1second');
  fail(report.configuration.readOnlyLookups===false,'the frozen no-lookup policy differs');
 }
 for(const key of['minimumSeconds','caseMs','readOnlyLookups','disabledProviders'])fail(same(raw.configuration[key],supplement.configuration[key]),'raw/supplement configuration differs: '+key);
 const common=Object.keys(raw.sourceHashes).filter(file=>Object.hasOwn(supplement.sourceHashes,file));
 for(const file of contract.requiredSharedPaths||['app.js','app.min.js','index.html','web-genres.js','data/runtime-catalog-v1/manifest.json'])fail(common.includes(file),'required shared asset/data hash missing: '+file);
 for(const file of common)fail(raw.sourceHashes[file]===supplement.sourceHashes[file],'shared asset/data hash differs: '+file);
 fail(raw.plan.length===contract.rawRows&&supplement.plan.length===contract.supplementRows&&raw.plan.length+supplement.plan.length===contract.unionRows,'raw/supplement/union planned counts differ');
 fail(supplement.supplementScope?.fullSupplementScope===true&&supplement.supplementScope.parentRawRows===contract.rawRows&&supplement.supplementScope.expectedAllExtraCases===contract.supplementRows,'supplement is partial or belongs to another raw plan');
 fail(hashRE.test(supplement.supplementScope.supplementPlanHash||''),'supplement plan hash missing');
 const traffic={raw:validateJournal(raw,rawJournal,'raw'),supplement:validateJournal(supplement,supplementJournal,'supplement')};
 const plans=[...raw.plan.map(p=>({...planIdentity(p,'raw'),report:raw,entry:rawEntries?.get(p.caseKey)})),...supplement.plan.map(p=>({...planIdentity(p,'supplement'),report:supplement,entry:supplementEntries?.get(p.caseKey)}))];
 fail(new Set(plans.map(p=>p.caseKey)).size===plans.length,'omitted/duplicated plan case keys across raw and supplement');
 if(contract.rawExpectedCaseKeys)fail(same(raw.plan.map(p=>p.caseKey),contract.rawExpectedCaseKeys),'raw plan omits/duplicates/reorders actual frozen shard occurrences');
 const styleIds=[...new Set(plans.map(p=>p.style))].sort();fail(styleIds.length===contract.styleCount,'style count differs');if(contract.styleIds)fail(same(styleIds,[...contract.styleIds].sort()),'actual styles differ from the served manifest');
 const newStyles=new Set(contract.newGenreStyles||[]);fail(newStyles.size===contract.newGenreStyleCount,'exact new genre style list required');
 const newPlans=plans.filter(p=>p.kind==='raw'&&newStyles.has(p.style));fail(newPlans.length===contract.newGenreRows,'new genre raw membership count differs');
 for(const style of newStyles)fail(newPlans.some(p=>p.style===style),'new genre style has no raw case: '+style);
 const planMap=new Map(plans.map(p=>[p.caseKey,p]));
 for(const p of plans){fail(p.entry&&p.entry.caseKey===p.caseKey&&p.entry.rowHash===p.rowHash,'bound offline entry missing/different: '+p.caseKey);fail(p.entry.row?.style===p.style&&p.entry.row?.artist===p.artist&&p.entry.row?.song===p.title,'entry artist/title/style differs: '+p.caseKey);fail(same(p.entry.recordingIds,p.recordingIds),'entry recording IDs differ: '+p.caseKey);if(p.kind==='raw')fail(digest(JSON.stringify(p.entry.row))===p.rowHash,'raw entry content hash differs: '+p.caseKey);}
 const latest=new Map(),first=new Map(),attemptKeys=new Set(),attemptTotals={raw:0,supplement:0};
 for(const[kind,report,ledger]of[['raw',raw,rawJournal],['supplement',supplement,supplementJournal]]){
  const ordered=[...report.attempts].sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt)||a.attemptNumber-b.attemptNumber);
  for(const a of ordered){const p=planMap.get(a.caseKey);fail(p&&p.kind===kind,'unknown/misfiled case: '+a.caseKey);fail(contract.engines.includes(a.engine)&&a.rowHash===p.rowHash,'attempt engine/row hash differs');fail(statuses.includes(a.status),'unknown status');fail(Number.isSafeInteger(a.attemptNumber)&&a.attemptNumber>0&&asDate(a.startedAt),'invalid attempt index/date');fail(!a.priorPhaseProvenance&&!a.importedPriorPhases?.length,'historical phase attempt is not current coverage');
   if(a.style!==undefined)fail(a.style===p.style,'attempt style differs');if(a.artist!==undefined)fail(a.artist===p.artist,'attempt artist differs');if(a.title!==undefined)fail(a.title===p.title,'attempt title differs');if(a.recordingIds!==undefined)fail(same(a.recordingIds,p.recordingIds),'attempt recording IDs differ');
   const ak=attemptKey(a);fail(!attemptKeys.has(ak),'duplicate attempt number/case');attemptKeys.add(ak);attemptTotals[kind]++;
   const started=ledger.started.get(ak),recorded=ledger.attempts.get(ak),runId=a.runId||recorded?.runId||started?.runId;
   fail(ledger.runs.get(runId)===report.identityHash&&same(ledger.startHashes.get(runId),report.sourceHashes),'case has no same-contract source/request-policy run after restart');
   fail(started?.runId===runId&&started.rowHash===a.rowHash,'case has no matching case_started receipt');
   if(a.status==='interrupted'&&a.recoveredFromJournal===true)fail(!recorded,'recovered unfinished case unexpectedly has a completed receipt');else fail(recorded?.runId===runId&&recorded.rowHash===a.rowHash&&recorded.fingerprint===attemptFingerprint(a),'report attempt lacks the same JSONL evidence');
   const verification=proveAttempt(a,p,p.entry,kind,report),key=keyOf(a.engine,a.caseKey),cell={kind,engine:a.engine,caseKey:a.caseKey,style:p.style,artist:p.artist,title:p.title,status:a.status,reason:a.reason||null,attemptNumber:a.attemptNumber,runId,startedAt:a.startedAt,identityClaim:p.identityEvidence,...verification};
   if(!first.has(key))first.set(key,cell);latest.set(key,cell);
  }
  fail([...ledger.attempts.keys()].every(key=>attemptKeys.has(key)),'JSONL has finished cases omitted from the final report');
 }
 const target=contract.unionRows*contract.engines.length;fail(latest.size===target,'missing case results: require every explicit plan x engine result, never synthesize pending');
 for(const p of plans)for(const engine of contract.engines)fail(latest.has(keyOf(engine,p.caseKey)),'missing planned case result');
 const styleRows=styleIds.map(style=>{const p=plans.filter(p=>p.style===style);return{style,rawRows:p.filter(p=>p.kind==='raw').length,supplementRows:p.filter(p=>p.kind==='supplement').length,targetPerEngine:p.length,engines:Object.fromEntries(contract.engines.map(engine=>[engine,{...counts(),coverDecoded:0,coverTruthfulFallback:0,coverFailed:0,coverUnobserved:0,independentProofBound:0,declaredIDBoundOnly:0,snapshotIdentityOnly:0}]))};});const styleMap=new Map(styleRows.map(r=>[r.style,r]));
 const statusTotals=counts(),byEngine=Object.fromEntries(contract.engines.map(engine=>[engine,{...counts(),target:contract.unionRows}])),identityTotals={},identityClaims={},covers={boundDecoded:0,truthfulFallbackOrNoDeclaredCover:0,failed:0,unobserved:0};
 for(const c of latest.values()){statusTotals[c.status]++;byEngine[c.engine][c.status]++;const st=styleMap.get(c.style).engines[c.engine];st[c.status]++;identityTotals[c.identity]=(identityTotals[c.identity]||0)+1;identityClaims[c.identityClaim]=(identityClaims[c.identityClaim]||0)+1;
  if(c.cover.status==='bound_cover_decoded'&&c.cover.passed){covers.boundDecoded++;st.coverDecoded++;}else if(c.cover.status==='truthful_fallback_or_no_bound_cover'&&c.cover.passed){covers.truthfulFallbackOrNoDeclaredCover++;st.coverTruthfulFallback++;}else if(c.cover.status==='unobserved'){covers.unobserved++;st.coverUnobserved++;}else{covers.failed++;st.coverFailed++;}
  if(c.proofBound)st.independentProofBound++;else if(c.identity==='declared_provider_ID_bound_not_upstream_identity_rechecked')st.declaredIDBoundOnly++;else if(c.identity==='published_snapshot_only_no_independent_identity')st.snapshotIdentityOnly++;
 }
 const allCells=[...latest.values()],newCells=allCells.filter(c=>c.kind==='raw'&&newStyles.has(c.style));
 const auditComplete=allCells.every(c=>assessedStatuses.has(c.status));
 const allPlaybackVerified=auditComplete&&allCells.every(c=>c.status==='played'&&c.audioVerified);
 const allDeclaredCoversVerified=allCells.every(c=>{const p=planMap.get(c.caseKey),declared=p.kind==='raw'?p.entry.row.cover_art_url:p.entry.supplement.binding.publishedCoverUrl;return!declared||c.cover.status==='bound_cover_decoded'&&c.cover.passed;});
 const newFailures=newCells.filter(c=>c.status!=='played'||!c.audioVerified||c.cover.status!=='bound_cover_decoded'||!c.cover.passed||!c.proofBound);
 const firstNonPlayback=[...first.values()].filter(c=>c.status!=='played').map(({kind,engine,caseKey,style,status,reason,attemptNumber,runId,startedAt})=>({kind,engine,caseKey,style,status,reason,attemptNumber,runId,startedAt,latestStatus:latest.get(keyOf(engine,caseKey)).status}));
 const firstFailures=firstNonPlayback.filter(c=>c.status!=='unavailable'),firstUnavailable=firstNonPlayback.filter(c=>c.status==='unavailable');
 return{schemaVersion:1,kind:'offline_catalog_playback_audit_summary',build:contract.build,origin:raw.origin,sourceSHA:raw.sha,inputRunIds:{raw:raw.runId,supplement:supplement.runId},harnessHashes:{raw:raw.harnessHash,supplement:supplement.harnessHash},sharedSourceHashes:Object.fromEntries(common.sort().map(file=>[file,raw.sourceHashes[file]])),supplementPlanHash:supplement.supplementScope.supplementPlanHash,
  coverage:{styles:styleIds.length,engines:contract.engines,rawRowsPerEngine:raw.plan.length,supplementRowsPerEngine:supplement.plan.length,totalCasesPerEngine:contract.unionRows,totalCaseEnginePairs:target,explicitLatestResults:latest.size,attemptTotals},auditComplete,allPlaybackVerified,allDeclaredCoversVerified,
  newGenreReleaseAcceptance:{passed:newCells.length===contract.newGenreRows*contract.engines.length&&newFailures.length===0&&raw.assetErrors.length===0&&raw.pageErrors.length===0,pageErrorCount:raw.pageErrors.length,pageErrorGate:{passed:raw.pageErrors.length===0,scope:'entire raw campaign, including legacy styles; zero JavaScript errors required',reason:raw.pageErrors.length?'raw_campaign_has_javascript_errors':null},styles:[...newStyles].sort(),membershipsPerEngine:contract.newGenreRows,requiredCaseEnginePairs:contract.newGenreRows*contract.engines.length,observed:newCells.length,played:newCells.filter(c=>c.status==='played'&&c.audioVerified).length,boundCoverDecoded:newCells.filter(c=>c.cover.status==='bound_cover_decoded'&&c.cover.passed).length,independentProofBound:newCells.filter(c=>c.proofBound).length,failures:newFailures.map(c=>({engine:c.engine,caseKey:c.caseKey,style:c.style,status:c.status,reason:c.reason,cover:c.cover.status,proofBound:c.proofBound}))},
  statuses:statusTotals,byEngine,covers,identity:{acceptedEvidence:identityTotals,sourceClaims:identityClaims,upstreamIdentityRecheckedBySummarizer:false},firstFailures,firstUnavailable:{count:firstUnavailable.length,sha256:digest(JSON.stringify(firstUnavailable)),evidence:'Every original unavailable receipt remains in the SHA-256-pinned input reports and journals; metadata unavailability is not recast as a browser failure.'},firstNonPlaybackCounts:Object.fromEntries(statuses.map(status=>[status,firstNonPlayback.filter(c=>c.status===status).length])),firstFailureCounts:Object.fromEntries(statuses.map(status=>[status,firstFailures.filter(c=>c.status===status).length])),
  diagnostics:{assetErrors:{raw:raw.assetErrors,supplement:supplement.assetErrors},pageErrors:{raw:raw.pageErrors,supplement:supplement.pageErrors}},traffic,
  limits:['Offline receipt revalidation only; no provider/browser/audio requests.','Unavailable is a metadata policy conclusion, not played audio. Missing results are rejected, never filled as pending.','HTTP/native/widget progress and prior reviewed proof remain separate; IDs are not cross-provider equivalences.','Historical phase1 is excluded. Request logs prove recorded blocks, not the total of allowed GETs.','newGenreReleaseAcceptance covers the1725 reviewed raw memberships in24new styles and additionally requires zero JavaScript errors across the entire raw campaign; legacy playback failures remain explicit.'],styles:styleRows};
}

async function readLocalExpected(file,hash){const absolute=path.resolve(root,file);fail(!path.isAbsolute(file)&&absolute.startsWith(root)&&absolute!==root,'source path outside checkout');const bytes=await fs.readFile(absolute);fail(digest(bytes)===hash,'current source differs from audited frozen bytes: '+file);return bytes;}
export async function prepareCatalogPlaybackAuditEntries(raw,supplement){
 const cache=new Map();const read=async file=>{if(!cache.has(file)){const expected=raw.sourceHashes[file]||supplement.sourceHashes[file];fail(hashRE.test(expected||''),'expected input source hash missing: '+file);cache.set(file,await readLocalExpected(file,expected));}return cache.get(file);};
 const registryBytes=await read('web-genres.js'),registry=createRequire(import.meta.url)('../web-genres.js');
 const definitions=registry.groups.flatMap(g=>g.styles),newStyles=definitions.map(s=>s.id);fail(newStyles.length===24,'served registry must contain24newstyles');
 fail(digest(await fs.readFile(path.join(root,'web-genres.js')))===digest(registryBytes),'genre registry changed while reading');
 const manifest=JSON.parse(await read('data/runtime-catalog-v1/manifest.json'));
 const app=createAppRuntimeTestContext((await read('app.js')).toString()),proofMap=new Map();app.window.location.protocol='https:';app.window.location.origin='https://sonicsearch.app';app.window.location.hostname='sonicsearch.app';app.window.SonicDiscoveryExperience=createRequire(import.meta.url)('../discovery-experience.js');fail(app.catalogTrackRecordingIds({deezerTrackId:'123'}).includes('deezer:123'),'actual recording ID normalizer is not available');
 for(const file of new Set([...Object.keys(raw.sourceHashes),...Object.keys(supplement.sourceHashes)]))if(file.startsWith('data/')&&/\.json$/.test(file)&&!file.includes('/runtime-catalog-v1/')){const bytes=await read(file);let payload;try{payload=JSON.parse(bytes);}catch{continue;}if(payload?.version!==1||!Array.isArray(payload.records)||!payload.style)continue;
  app.registerReviewedStyleCatalog(payload.style,payload);const genre=definitions.find(s=>s.id===payload.style);if(genre)validateReviewedWebGenreCatalog(payload,payload.style,file);
  for(const record of payload.records){const row=compactRow(record.row,file);if(!row)continue;const key=payload.style+'|'+record.proof.recordingId+'|'+digest(JSON.stringify(row));proofMap.set(key,{proof:record.proof,verified:true});}
 }
 const rawExpectedCaseKeys=[],occurrences=new Map();for(const style of Object.keys(manifest.styles).sort()){const file='data/runtime-catalog-v1/'+manifest.styles[style],rows=JSON.parse(await read(file));fail(rows.length===manifest.counts[style],'served manifest/shard count differs: '+style);for(const row of rows){const rowHash=digest(JSON.stringify(row)),recordingIds=recordingIdsForRow(row),stable=digest(JSON.stringify({style,recordingIds,artist:row.artist,title:row.song,rowHash})),n=(occurrences.get(stable)||0)+1;occurrences.set(stable,n);rawExpectedCaseKeys.push(`${style}|${recordingIds[0]||'metadata-only'}|${stable.slice(0,20)}|${n}`);}}
 fail(same(raw.plan.map(p=>p.caseKey),rawExpectedCaseKeys),'raw report plan does not cover each actual frozen shard row exactly once');
 const rowCache=new Map(),rawEntries=new Map();for(const p of raw.plan){if(!rowCache.has(p.catalogPath)){const rows=JSON.parse(await read(p.catalogPath));rowCache.set(p.catalogPath,new Map(rows.map(row=>[digest(JSON.stringify(row)),row])));}const row=rowCache.get(p.catalogPath).get(p.rowHash);fail(row,'raw plan row not present in hashed shard: '+p.caseKey);const proof=proofMap.get(p.style+'|'+row.recording_id+'|'+p.rowHash);rawEntries.set(p.caseKey,{...p,row,proof:proof?.proof,independentProofVerified:proof?.verified===true,publishedPreview:p.expiredAtPlan?'':app.normalizePreviewUrl(row.preview_url||'')});}
 const scope=supplement.supplementScope,supplementPath=path.resolve(root,scope.supplementPath),bytes=await fs.readFile(supplementPath);fail(digest(bytes)===scope.supplementPlanHash,'supplement coverage plan bytes differ');const plan=JSON.parse(bytes);fail(plan.appBuild===raw.build&&plan.rawPlan?.rawRows===11893&&plan.supplement?.uniqueCases===569,'supplement source plan belongs to another build/count');
 for(const file of Object.keys(plan.sourceHashes||{}).filter(file=>raw.sourceHashes[file]||supplement.sourceHashes[file]))fail(plan.sourceHashes[file]===(raw.sourceHashes[file]||supplement.sourceHashes[file]),'supplement source-plan hash differs: '+file);
 const items=new Map(plan.cases.map(item=>[item.caseKey,item]));fail(items.size===569,'supplement coverage plan duplicate or missing cases');const supplementEntries=new Map();for(const p of supplement.plan){const item=items.get(p.caseKey);fail(item&&same(item,p.supplement),'reported supplement binding differs from hashed source plan: '+p.caseKey);const normalizeStrings=value=>typeof value==='string'?value.normalize('NFKC'):Array.isArray(value)?value.map(normalizeStrings):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,normalizeStrings(value[k])])):value;
  const canonicalHash=value=>digest(JSON.stringify(normalizeStrings(value)));const origin=item.origins[0];
  if(item.kind==='inline'){const original=app.catalog[item.fixture.catalogIndex];fail(original&&canonicalHash(original)===item.fixture.originalTrackHash&&same(original,item.fixture.originalTrack),'supplement inline original snapshot/source[index] differs');fail(origin.source==='app.js:catalog'&&origin.index===item.fixture.catalogIndex,'supplement inline locator differs');const metadata=app.catalogTrackMetadata(original),unique=v=>[...new Set(v.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))];fail(same(unique([original.previewUrl,...(original.previewCandidates||[]),metadata.preview_url]),item.binding.publishedCandidateUrls),'supplement inline declared candidates differ from actual source');fail((metadata.recording_id||'')===item.binding.publishedMetadataSnapshot.recordingId&&(metadata.preview_url||'')===item.binding.publishedMetadataSnapshot.declaredPreviewUrl&&(metadata.cover_art_url||'')===item.binding.publishedMetadataSnapshot.coverArtUrl,'supplement inline metadata snapshot differs');}
  else{fail(item.kind==='reviewed-extra','unknown supplement fixture kind');const payload=JSON.parse(await read(origin.source)),record=payload.records?.[origin.index];fail(record&&canonicalHash(record)===origin.originalRecordHash&&same(record.proof,item.fixture.proof)&&same(compactRow(record.row,origin.source),item.fixture.row),'supplement reviewed original source/index/compaction/proof differs');}
  const e=supplementEntry(item);e.independentProofVerified=item.kind==='reviewed-extra'&&Boolean(app.reviewedCatalogRowMatches(item.fixture.row,item.fixture.proof));supplementEntries.set(p.caseKey,e);}
 return{rawEntries,supplementEntries,styleIds:Object.keys(manifest.styles),newGenreStyles:newStyles,rawExpectedCaseKeys};
}
function csv(summary){const engines=summary.coverage.engines,fields=['style','rawRows','supplementRows','targetPerEngine',...engines.flatMap(engine=>[...statuses,'coverDecoded','coverTruthfulFallback','coverFailed','coverUnobserved','independentProofBound','declaredIDBoundOnly','snapshotIdentityOnly'].map(key=>engine+'_'+key))];const rows=summary.styles.map(style=>fields.map(field=>{const engine=engines.find(e=>field.startsWith(e+'_'));return engine?style.engines[engine][field.slice(engine.length+1)]:style[field];}));return fields.join(',')+'\n'+rows.map(row=>row.map(v=>JSON.stringify(v??'')).join(',')).join('\n')+'\n';}
async function main(){const args=process.argv.slice(2),opt=(key,fallback='')=>args.find(a=>a.startsWith('--'+key+'='))?.slice(key.length+3)||fallback;if(args.includes('--help')){console.log('node scripts/summarize-catalog-playback-audit.mjs --raw=FINAL_RAW_JSON --supplement=FINAL_SUPPLEMENT_JSON [--raw-journal=PATH] [--supplement-journal=PATH] [--output=reports/catalog-playback-audit-20261209.json] [--csv=reports/catalog-playback-audit-20261209.styles.csv]\nOffline only. Refuses unfinished source verification, missing/duplicate coverage, changed shared hashes, unlogged policy blocks or historical phase1. Production contract:11893raw+569extra=12462/engine,204styles,Chromium+WebKit,buildgenredepth2; new24reviewed styles1725memberships/engine. Writes no report until all validation succeeds.');return;}
 fail(opt('raw')&&opt('supplement'),'--raw and --supplement are required; no historical/default input');const rawPath=path.resolve(root,opt('raw')),supplementPath=path.resolve(root,opt('supplement'));const rawBytes=await fs.readFile(rawPath),supplementBytes=await fs.readFile(supplementPath),raw=JSON.parse(rawBytes),supplement=JSON.parse(supplementBytes);validateFinished(raw,'raw');validateFinished(supplement,'supplement');
 const entries=await prepareCatalogPlaybackAuditEntries(raw,supplement),[rawJournal,supplementJournal]=await Promise.all([journalLedgerFromFile(path.resolve(root,opt('raw-journal',rawPath+'.jsonl'))),journalLedgerFromFile(path.resolve(root,opt('supplement-journal',supplementPath+'.jsonl')))]);
 const summary=summarizeCatalogPlaybackAudit({raw,supplement,rawJournal,supplementJournal,...entries},{styleIds:entries.styleIds,newGenreStyles:entries.newGenreStyles,rawExpectedCaseKeys:entries.rawExpectedCaseKeys});summary.generatedAt=new Date().toISOString();summary.inputs={raw:{path:path.relative(root,rawPath),sha256:digest(rawBytes)},supplement:{path:path.relative(root,supplementPath),sha256:digest(supplementBytes)}};
 const output=path.resolve(root,opt('output','reports/catalog-playback-audit-20261209.json')),table=path.resolve(root,opt('csv','reports/catalog-playback-audit-20261209.styles.csv'));fail(![rawPath,supplementPath].includes(output)&&![rawPath,supplementPath].includes(table)&&output!==table,'output would overwrite an input');await fs.mkdir(path.dirname(output),{recursive:true});await fs.mkdir(path.dirname(table),{recursive:true});await fs.writeFile(output,JSON.stringify(summary,null,2)+'\n',{flag:'wx'});await fs.writeFile(table,csv(summary),{flag:'wx'});console.log(JSON.stringify({output,table,auditComplete:summary.auditComplete,allPlaybackVerified:summary.allPlaybackVerified,newGenreReleaseAcceptance:summary.newGenreReleaseAcceptance.passed,statuses:summary.statuses}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
