import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {recordingAuditRequestPolicy} from './lib/recording-audit-request-policy.mjs';

const source=await readFile(new URL('./verify-all-style-audio.mjs',import.meta.url),'utf8');
function actualFunction(name) {
  const match=source.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`,'m'));
  assert.ok(match,`Missing actual runner function ${name}`);
  return match[0];
}
const configuration=vm.createContext({assert});
vm.runInContext(['playbackLookupOptIn','auditLookupLimit'].map(actualFunction).join('\n'),configuration);
assert.equal(configuration.playbackLookupOptIn(['--no-lookups','--read-only-lookups'],{SONIC_AUDIO_MUSIC_LOOKUPS:'true'}),false);
assert.equal(configuration.playbackLookupOptIn([],{SONIC_AUDIO_MUSIC_LOOKUPS:'true'}),true);
assert.equal(configuration.playbackLookupOptIn([],{}),false);
assert.equal(configuration.auditLookupLimit('0',2000,5000),0);
assert.equal(configuration.auditLookupLimit(undefined,2000,5000),2000);
for(const invalid of ['-1','1.5','invalid','Infinity']) assert.throws(()=>configuration.auditLookupLimit(invalid,2000,5000));

const origin='https://sonicsearch.app';
const lookupPaths=new Set(['spotify-search','youtube-search','soundcloud-search','track-metadata']);
async function fixture({allowLookups=false,limit=2,postLimit=2,caseLimit=2,researchPolicy={},pauses=[]}={}) {
  const report={blockedRequests:{},blockedRequestsByStyle:{},lookupRequests:0,lookupPosts:0};
  const page={__qaPageId:1,__qaStyle:'hip_hop'};
  let handler;
  const context=vm.createContext({assert,URL,Buffer,recordingAuditRequestPolicy,origin,allowLookups,lookupPaths,report,
    disabledProviders:['deezer'],researchPolicy,bypass:'',lookupRequestLimit:limit,lookupPostLimit:postLimit,perCaseLookupLimit:caseLimit,
    pausedLookupEndpoints:new Map(pauses.map(key=>[key,Infinity])),lookupCaseCounts:new Map(),lookupRequestContext:new WeakMap(),
    fetch:()=>{throw Error('Network forbidden in this test');}});
  vm.runInContext('let lookupRequests=0,lookupPosts=0;\n'+['appLookupEndpoint','previewLookup','prepareBrowser'].map(actualFunction).join('\n'),context);
  await context.prepareBrowser({route:async (_pattern,value)=>{handler=value;},request:{get:()=>{throw Error('Unexpected context request');}}});
  return {report,async request(value,{method='GET',body='{}',contentType='application/json',resourceType='fetch'}={}) {
    let action;
    const before={...report.blockedRequestsByStyle.hip_hop};
    const request={url:()=>value,method:()=>method,resourceType:()=>resourceType,postData:()=>body,
      headers:()=>({'content-type':contentType}),frame:()=>({page:()=>page})};
    await handler({request:()=>request,continue:()=>{action='allowed';},abort:()=>{action='blocked';}});
    const reasons=Object.entries(report.blockedRequestsByStyle.hip_hop||{}).filter(([key,count])=>count>(before[key]||0)).map(([key])=>key);
    return {action,reason:reasons[0]};
  }};
}

{
  const f=await fixture();
  for(const method of ['GET','POST']) {
    for(const url of ['https://itunes.apple.com/search?term=fixture&callback=jsonp','https://itunes.apple.com/lookup?id=1',origin+'/api/track-metadata',origin+'/api/music?route=cover-art']) {
      assert.equal((await f.request(url,{method})).action,'blocked',`${method} metadata must not escape no-lookups`);
    }
    for(const endpoint of lookupPaths) {
      assert.equal((await f.request(origin+'/api/'+endpoint+(method==='GET'?'?artist=fixture':''),{method})).action,'blocked');
      assert.equal((await f.request(origin+'/api/music?route='+endpoint,{method})).action,'blocked');
    }
  }
  assert.equal(f.report.lookupRequests,0);
  assert.equal(f.report.lookupPosts,0);
}
{
  const f=await fixture({allowLookups:true,researchPolicy:{itunes:{paused:true}}});
  for(const method of ['GET','POST']) {
    for(const url of ['https://itunes.apple.com/search?callback=jsonp','https://api.music.apple.com/v1/catalog/us/songs/1',origin+'/api/music?route=track-metadata']) {
      assert.equal((await f.request(url,{method})).reason,'provider_research_paused');
    }
  }
  assert.equal(f.report.lookupRequests,0);
}
{
  const f=await fixture({researchPolicy:{itunes:{paused:true}}});
  for(const url of ['https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/fixture.m4a','https://audio-ssl.mzstatic.com/itunes-assets/AudioPreview/fixture.m4a','https://is1-ssl.mzstatic.com/image/thumb/fixture/600x600bb.jpg']) {
    assert.equal((await f.request(url,{resourceType:'media'})).action,'allowed','Approved Apple media remains separate from paused metadata');
  }
  for(const url of ['https://api.deezer.com/track/1?output=jsonp','https://cdnt-preview.dzcdn.net/api/1/1/0/a.mp3','https://cdns-preview-a.dzcdn.net/stream.mp3',origin+'/api/deezer-preview?id=1']) {
    assert.equal((await f.request(url,{resourceType:'media'})).reason,'provider_explicitly_disabled');
  }
  assert.equal((await f.request('https://www.youtube.com/youtubei/v1/player',{method:'POST'})).action,'allowed','Anonymous widget transport is retained');
  assert.equal((await f.request(origin+'/api/profile',{method:'POST'})).reason,'app_or_account_write');
  assert.equal((await f.request('https://db.supabase.co/rest/v1/likes',{method:'POST'})).reason,'app_or_account_write');
  assert.equal((await f.request('https://www.google-analytics.com/collect')).reason,'analytics');
}
for(const options of [{limit:0},{caseLimit:0}]) {
  const f=await fixture({allowLookups:true,...options});
  assert.equal((await f.request('https://itunes.apple.com/lookup?id=1')).reason,'lookup_budget_exhausted');
  assert.equal((await f.request(origin+'/api/spotify-search',{method:'POST'})).reason,'lookup_budget_exhausted');
  assert.equal(f.report.lookupRequests,0);
  assert.equal(f.report.lookupPosts,0);
}
{
  const f=await fixture({allowLookups:true,limit:1});
  assert.equal((await f.request('https://itunes.apple.com/lookup?id=1')).action,'allowed');
  assert.equal((await f.request(origin+'/api/spotify-search',{method:'POST'})).reason,'lookup_budget_exhausted','An Apple GET consumes the same finite request budget');
  assert.equal(f.report.lookupRequests,1);
  assert.equal(f.report.lookupPosts,0);
}
{
  const f=await fixture({allowLookups:true,postLimit:1});
  assert.equal((await f.request(origin+'/api/spotify-search',{method:'POST'})).action,'allowed');
  assert.equal((await f.request(origin+'/api/youtube-search',{method:'POST'})).reason,'lookup_budget_exhausted');
  assert.equal(f.report.lookupRequests,1);
  assert.equal(f.report.lookupPosts,1);
}
{
  const f=await fixture({allowLookups:true,pauses:['spotify-search','apple_metadata:itunes.apple.com']});
  assert.equal((await f.request(origin+'/api/spotify-search',{method:'POST'})).reason,'lookup_rate_limit_pause');
  assert.equal((await f.request('https://itunes.apple.com/lookup?id=1')).reason,'lookup_rate_limit_pause');
  assert.equal(f.report.lookupRequests,0);
}
{
  const f=await fixture({allowLookups:true});
  assert.equal((await f.request(origin+'/api/spotify-search?artist=fixture')).reason,'lookup_method_not_allowed');
  for(const body of ['[]','null','not json']) assert.equal((await f.request(origin+'/api/spotify-search',{method:'POST',body})).reason,'invalid_lookup_json');
}

// The real resume function must reject historical evidence from an older
// harness or traffic policy, even if app/source SHA is unchanged.
for(const mismatch of ['harnessHash','policy','none']) {
  const report={schemaVersion:2,minimumPlayedSeconds:1,engine:'chromium',readOnlyLookups:false,origin,sha:'fixture',build:'fixture',deployment:null,
    harnessHash:'current',requestPolicy:{identityHash:'current-policy'},sourceHashes:{'app.min.js':'fixture'},expectedStyles:['hip_hop'],results:[],resumedProofs:0};
  const previous=structuredClone(report);previous.results=[{style:'hip_hop',status:'played',playedSeconds:1.2}];
  if(mismatch==='harnessHash')previous.harnessHash='historical';
  if(mismatch==='policy')previous.requestPolicy.identityHash='historical-policy';
  const context=vm.createContext({report,process:{env:{SONIC_AUDIO_RESUME:'true'}},readFile:async()=>JSON.stringify(previous),reportPath:'unused',minimumPlayedSeconds:1,allowLookups:false,origin,sha:'fixture',build:'fixture',deployment:null});
  vm.runInContext(actualFunction('resumePassed'),context);
  await context.resumePassed(new Map());
  assert.equal(report.results.length,mismatch==='none'?1:0);
}
console.log('PASS actual style-audio routing offline: GET/JSONP+POST no-lookups, persistent pause, zero/shared budgets, disabled Deezer, approved Apple CDNs, anonymous widget transport, write/analytics blocks and historical-resume isolation. No requests or browser.');
