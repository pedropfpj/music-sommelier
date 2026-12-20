import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const discoveryModule=createRequire(import.meta.url)('../discovery-experience.js');
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';

// Full production functions execute offline. DOM/audio/provider boundaries are
// deterministic fixtures; no URL is fetched and no playback availability is claimed.
const sourcePath=process.env.SONIC_AUTO_FEED_APP_PATH;
const source=sourcePath?await readFile(sourcePath,'utf8'):await readFile(new URL('../app.js',import.meta.url),'utf8');
const rows=JSON.parse(await readFile(new URL('../data/runtime-catalog-v1/styles/disco_house.json',import.meta.url),'utf8'));
const manualRows=rows.filter(r=>['3903927132','658286087'].includes(String(r.bandcamp_track_id)));
const directRow=rows.find(r=>r.artist==='Art of Tones'&&r.song==='Unstopped');
assert.equal(manualRows.length,2);assert.ok(directRow?.preview_url);
const plain=value=>JSON.parse(JSON.stringify(value)),noop=()=>{};
const results=[],startedAt=new Date().toISOString();
async function check(name,run){try{await run();results.push({name,passed:true});}catch(error){results.push({name,passed:false,error:error.stack||error.message});}}
function runtime(importRows=[]){
 const c=createAppRuntimeTestContext(source),timers=[],boundaries={events:[],fetches:[],embeds:[],direct:[],artistFallbacks:0,commits:[]};
 c.window.SonicDiscoveryExperience=discoveryModule;c.window.location.protocol='http:';c.window.location.search='';c.document.documentElement.dataset.webAudience='true';
 c.window.setTimeout=(callback,ms)=>{timers.push({callback,ms});return timers.length;};c.window.clearTimeout=noop;
 c.fetch=async(...args)=>{boundaries.fetches.push(args);throw Error('Network forbidden in automatic preview regression');};
 c.catalog.length=0;if(importRows.length)c.mergeExternalDatasetRows(importRows,'dataset_local_runtime_automatic_preview_fixture');
 c.currentAuthUser={mode:'guest',username:'Offline automatic preview regression'};
 c.styleEl={value:'disco_house',options:[{value:'disco_house'},{value:'techno'}]};
 for(const name of ['context','energy','bpm','vocals'])c[name+'El']={value:''};
 c.lastPrefs={style:'disco_house',context:'',energy:'',bpm:'',vocals:''};c.swipeUserAnchoredStyle='disco_house';
 c.currentActiveAppTabName=()=> 'discover';
 return{c,timers,boundaries};
}
function node(){const classes=new Set(),attrs=new Map();let src='';return{dataset:{},disabled:false,textContent:'',style:{setProperty:noop},
 classList:{add:(...s)=>s.forEach(x=>classes.add(x)),remove:(...s)=>s.forEach(x=>classes.delete(x)),toggle:(s,force)=>force?classes.add(s):classes.delete(s),contains:s=>classes.has(s)},
 get src(){return src;},set src(v){src=String(v);attrs.set('src',src);},get currentSrc(){return src;},
 setAttribute:(k,v)=>attrs.set(k,String(v)),getAttribute:k=>attrs.get(k)||null,removeAttribute(k){attrs.delete(k);if(k==='src')src='';},
 load:noop,pause:noop,addEventListener:noop,removeEventListener:noop,querySelectorAll:()=>[],readyState:4,error:null,paused:true,currentTime:0,volume:.8,muted:false};}
function renderer(importRows=[]){
 const f=runtime(importRows),{c,boundaries}=f;boundaries.painted=[];
 c.renderRecommendation=(track,prefs)=>{boundaries.events.push({kind:'paint',track});boundaries.painted.push({track,prefs});};c.renderDiscovery=noop;
 for(const name of ['renderStyleInfoBubble','applyGenreVibeTheme','renderSwipeStyleRail','renderDiscoveryFilterSummary','renderRecommendationRecovery','scrollResultPanelIntoView','playUiSfx','savePreferences','saveProgress','scheduleSuggestionQueueRefresh','trackRecommendationEvent','trackBetaEventOnce','recordDailyMusicAction'])c[name]=noop;
 for(const name of ['previewPanel','previewStatus','trackPreview','listeningPrompt','previewPlayBtn'])c[name]=node();
 for(const name of ['bpmInfo','energyInfo','releaseInfo','durationInfo','catalogInfo','youtubeLink'])c[name]=null;
 for(const name of ['setPreviewPrimaryPlaybackState','setTrackPreviewVisualState','syncYouTubePreviewAttemptForTrack','renderNowPlayingGenre','renderTrackCardSignals','renderRecommendationTrust'])c[name]=noop;
 c.previewAutoplayRequested=()=>true;c.t=key=>key;c.getTrackMetadata=()=>({});
 c.stopAllActivePlayback=()=>{c.playbackGeneration+=1;c.activePlayback={type:'none',trackKey:'',generation:c.playbackGeneration,state:'idle',player:null};return c.playbackGeneration;};
 c.resolveYouTubeVideoFromApi=async()=>false;c.resolveSoundCloudEmbedForTrack=async()=>false;c.resolvePreviewForTrack=async()=>null;
 c.startEmbeddedPreviewPlaybackFromUserGesture=(track,source)=>{boundaries.embeds.push({track,source});return true;};
 boundaries.nativeStart=c.startTrackPreviewPlayback;
 c.startTrackPreviewPlayback=async(audio,options)=>{boundaries.events.push({kind:'audio-start',track:c.currentRecommendation,source:audio.src});boundaries.direct.push({source:audio.src,track:c.currentRecommendation,options});const generation=++c.playbackGeneration;c.activePlayback={type:'preview',trackKey:c.recommendationTrackKey(c.currentRecommendation),generation,state:'playing',player:audio};return{ok:true,generation};};
 c.pickPlayableArtistPreviewFallback=async()=>{boundaries.artistFallbacks+=1;return{artist:'Different fixture recording',song:'Must never replace the requested recording',previewUrl:directRow.preview_url};};
 const commit=c.commitTrackPreviewSource;c.commitTrackPreviewSource=(...args)=>{boundaries.commits.push(args);return commit(...args);};
 return f;
}
await check('a formerly manual Bandcamp title can play its own verified Apple preview',async()=>{
 const row=rows.find(r=>r.bandcamp_track_id==='1123673158');
 assert.equal(row.recording_id,'apple_music:1784009099');
 const {c,boundaries}=renderer([row]),track=c.catalog.find(t=>t.artist==='Oliver Dollar');
 c.currentRecommendation=track;
 assert.ok(c.trackHasAutomaticDiscoveryPreview(track));
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),true);
 assert.equal(boundaries.embeds.length,0);
 assert.equal(boundaries.direct[0].source,row.preview_url);
});
await check('only the synchronous web handoff reuses its own playback stop',async()=>{
 for (const variant of ['stopped','stale','other-player','other-src','src-object','source-child','playing','retry','outside-swipe']) {
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.currentRecommendation=track;
  c.isWebVisualRefreshEnabled=()=>true;
  c.swipeFeedbackBusy=variant!=='outside-swipe';
  c.playbackGeneration=7;
  c.activePlayback={type:variant==='other-player'?'dj':'none',generation:7,state:'stopped'};
  c.trackPreview.paused=variant!=='playing';
  c.trackPreview.hasAttribute=()=>variant==='other-src';
  c.trackPreview.srcObject=variant==='src-object'?{}:null;
  c.trackPreview.querySelector=name=>name==='source'&&variant==='source-child'?{}:null;
  const stop=c.stopAllActivePlayback;
  let renders=0;
  c.stopAllActivePlayback=options=>{if(options?.reason==='render_preview')renders++;return stop(options);};
  const stoppedGeneration=variant==='retry'?undefined:variant==='stale'?6:7;
  const attempt=c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration});
  assert.equal(boundaries.direct.length,1,variant+': autoplay must be requested before yielding the gesture');
  assert.equal(await attempt,true,variant);
  assert.equal(renders,variant==='stopped'?0:1,variant);
  assert.equal(boundaries.direct.length,1,variant);
  assert.equal(boundaries.commits.length,1,variant);
  const expected=variant==='stopped'?7:undefined;
  assert.equal(boundaries.commits[0][3],expected,variant+': commit must receive only a reusable stop');
  assert.equal(boundaries.direct[0].options.stoppedGeneration,expected,variant+': play must receive only a reusable stop');
  assert.equal(boundaries.direct[0].options.automatic,true,variant);
 }
});
await check('a prepared swipe starts exactly once between card commit and secondary rendering',async()=>{
 const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
 c.isWebVisualRefreshEnabled=()=>true;c.swipeFeedbackBusy=true;
 c.playbackGeneration=7;c.activePlayback={type:'none',generation:7,state:'stopped'};
 c.trackPreview.hasAttribute=()=>false;c.trackPreview.querySelector=()=>null;
 const paint=c.renderRecommendation;
 c.renderRecommendation=(shown,prefs,options)=>{
  paint(shown,prefs);
  options.onSwipeCardReady();
  boundaries.events.push({kind:'details'});
 };
 assert.equal(c.presentInstantSwipeRecommendation({track,prefs:c.lastPrefs,stoppedGeneration:7}),true);
 assert.deepEqual(boundaries.events.map(e=>e.kind),['paint','audio-start','details']);
 assert.equal(boundaries.direct[0].track,track);
 assert.equal(await c.automaticDiscoveryPreviewAttempts.get(track),true);
 assert.equal(boundaries.commits.length,1);
});
await check('only a requested swipe preloads the exact clip on the visible player, then resets',async()=>{
 for(const requested of [true,false]){
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.isWebVisualRefreshEnabled=()=>true;
  c.currentRecommendation=track;c.swipeFeedbackBusy=true;
  c.playbackGeneration=7;c.activePlayback={type:'none',generation:7,state:'stopped'};
  const audio=c.trackPreview,loads=[];
  audio.hasAttribute=()=>Boolean(audio.src);audio.querySelector=()=>null;
  audio.preload='none';audio.load=()=>loads.push([audio.preload,audio.src]);
  const ok=await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration:7,autoplay:requested});
  assert.equal(ok,true);
  assert.deepEqual(loads,[[requested?'auto':'none',track.previewUrl]]);
  assert.equal(boundaries.direct.length,Number(requested));
  c.resetTrackPreviewElement(audio);
  assert.equal(audio.preload,'none');
 }
});
await check('only an exact buffered touch preview bypasses the paint wait, on the same player',async()=>{
 for(const variant of ['ready','metadata','stale','redirect','error','hidden']){
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.isWebVisualRefreshEnabled=()=>true;c.swipeFeedbackBusy=true;c.currentRecommendation=track;
  c.playbackGeneration=7;c.activePlayback={type:'none',generation:7,state:'stopped'};
  const audio=c.trackPreview;audio.hasAttribute=()=>false;audio.querySelector=()=>null;
  const url=track.previewUrl,other='https://example.invalid/stale';
  c.prewarmedSwipeAudioByTrack.set(c.recommendationTrackKey(track),{
   readyState:variant==='metadata'?1:3,error:variant==='error'?{code:2}:null,
   currentSrc:variant==='stale'?other:url,src:variant==='redirect'?other:url,
   play(){assert.fail('Detached players must never play');}
  });
  c.previewAutoplayRequested=()=>variant!=='hidden';
  let expire;
  c.window.requestAnimationFrame=()=>1;c.window.cancelAnimationFrame=noop;
  c.window.setTimeout=fn=>{expire=fn;return 2;};
  const attempt=c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration:7,afterTouchGlide:true});
  assert.equal(boundaries.direct.length,Number(variant==='ready'),variant);
  if(!['ready','hidden'].includes(variant))expire();
  assert.equal(await attempt,true,variant);
  assert.equal(c.trackPreview,audio);
  assert.equal(boundaries.direct.length,Number(variant!=='hidden'),variant);
  if(variant!=='hidden')assert.equal(c.activePlayback.player,audio);
 }
});
await check('web opening caps speculative players and yields when a visitor starts choosing',async()=>{
 for(const busy of [false,true]) {
  const {c}=renderer([directRow]),batches=[];
  c.currentRecommendation=null;c.isWebVisualRefreshEnabled=()=>true;
  c.catalog=Array.from({length:10},(_,i)=>({artist:'a'+i,song:'t'+i,style:'techno'}));
  c.isTrackEligibleForRecommendation=c.trackAllowedForFriendlyFirstImpression=c.trackHasReliableAudioPreview=()=>true;
  c.trackBlockedByKnownSignals=()=>false;c.FRIENDLY_FIRST_IMPRESSION_STYLE_SET=new Set(['techno']);
  c.prewarmPlaybackCandidates=tracks=>batches.push(tracks.length);
  c.pickOpeningSurpriseTrack=()=>c.catalog[9];
  c.buildGlobalTrackExclusionSet=()=>({});c.buildGlobalArtistExclusionSet=()=>new Set();
  c.ensureOpeningRotationSlot=async()=>{c.recommendationRunBusy=busy;};
  await c.prewarmFriendlyOpeningTrack();
  assert.deepEqual(batches,busy?[2]:[2,1]);
  c.currentRecommendation=c.catalog[4];
  await c.prewarmFriendlyOpeningTrack();
  assert.equal(batches.length,busy?1:2);
 }
});
await check('only the exact fresh player is removed from standby and promoted without another load',async()=>{
 const {c}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
 const key=c.recommendationTrackKey(track),url=track.previewUrl;
 c.trackPreview.isConnected=true;
 const make=()=>{const a=node();a.src=url;return a;};
 for(const overrides of [{paused:false},{ended:true},{seeking:true},{currentTime:1},{srcObject:{}},
   {isConnected:true},{parentNode:{}},{readyState:2},{error:{}},{src:url+'?changed'},{querySelector:()=>({})}]){
  const warm=Object.assign(make(),overrides);
  c.prewarmedSwipeAudioByTrack.set(key,warm);
  assert.equal(c.takePreparedSwipePlayer(track,key,url),null);
  assert.equal(c.prewarmedSwipeAudioByTrack.get(key),warm);
 }
 const redirect=make();Object.defineProperty(redirect,'currentSrc',{value:url+'?redirect'});
 c.prewarmedSwipeAudioByTrack.set(key,redirect);
 assert.equal(c.takePreparedSwipePlayer(track,key,url),null);
 c.prewarmedSwipeAudioByTrack.set(key,make());
 c.document.activeElement=c.trackPreview;
 assert.equal(c.takePreparedSwipePlayer(track,key,url),null);
});
await check('only exact players still fetching at readyState 1 or 2 can continue a slow request',()=>{
 for (const [state,network,accept] of [[0,2,false],[1,1,false],[1,2,true],[2,1,false],[2,2,true]]) {
  const {c}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  const key=c.recommendationTrackKey(track),warm=node();
  warm.readyState=state;warm.networkState=network;warm.src=track.previewUrl;
  warm.load=()=>assert.fail('must not restart an in-flight preload');
  c.trackPreview.isConnected=true;
  c.prewarmedSwipeAudioByTrack.set(key,warm);
  assert.equal(c.takePreparedSwipePlayer(track,key,track.previewUrl),accept?warm:null);
  assert.equal(c.prewarmedSwipeAudioByTrack.has(key),!accept);
 }
});

await check('staged media has no active identity, never displaces a playing source and cannot outlive promotion',async()=>{
 const {c}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
 const old=c.trackPreview,warm=node(),key=c.recommendationTrackKey(track);
 const callbacks=new Map();
 let registrations=0;
 warm.addEventListener=(name,fn)=>{registrations++;callbacks.set(name,fn);};
 old.controls=true;old.id='trackPreview';old.isConnected=true;old.parentNode={};
 old.after=audio=>{audio.parentNode=old.parentNode;audio.isConnected=true;};
 old.remove=()=>{old.isConnected=false;old.parentNode=null;};
 old.hasAttribute=()=>false;
 warm.remove=()=>{warm.isConnected=false;warm.parentNode=null;};
 warm.src=track.previewUrl;
 c.prewarmedSwipeAudioByTrack.set(key,warm);
 c.currentRecommendation=track;
 c.activePlayback={type:'none',generation:7,state:'stopped'};
 c.playbackGeneration=7;
 c.recommendationPreviewRenderToken=9;
 const batch=[{track,knownPreview:track.previewUrl}];
 c.stageSwipePlayers(batch);
 assert.ok(warm.inert && warm.isConnected && !warm.id && warm.paused);
 assert.equal(c.trackPreview,old);
 const stagedRegistrations=registrations;
 const owner=c.activePlayback;
 assert.ok(callbacks.has('playing') && callbacks.has('pause'));
 await callbacks.get('play')({target:warm});
 assert.equal(c.activePlayback,owner);
 warm.remove();
 assert.equal(c.takePreparedSwipePlayer(track,key,track.previewUrl),null);
 c.stageSwipePlayers([]);
 assert.ok(!warm.inert && !warm.isConnected && !c.stagedSwipePlayers.has(warm));
 c.stageSwipePlayers(batch);
 assert.ok(c.commitTrackPreviewSource(track,track.previewUrl,9,7,true));
 assert.equal(c.trackPreview,warm);
 assert.ok(!old.isConnected && warm.isConnected && !warm.inert && !warm.getAttribute('aria-hidden'));
 assert.equal(warm.id,old.id);
 assert.equal(registrations,stagedRegistrations,'remount and promotion must not rebind the player');
 assert.ok(!c.prewarmedSwipeAudioByTrack.has(key) && !c.stagedSwipePlayers.has(warm));
 c.stageSwipePlayers([]);
 assert.ok(warm.isConnected);
});

await check('a warm player starts once and a blocked promotion can retry only on its own unlocked predecessor',async()=>{
 for(const variant of ['play','blocked','both-blocked','later-vote','stale-session','hidden','other-owner','changed-source','stall']){
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.isWebVisualRefreshEnabled=()=>true;c.currentRecommendation=track;c.swipeFeedbackBusy=true;
  c.playbackGeneration=7;c.activePlayback={type:'none',generation:7,state:'stopped'};
  c.startTrackPreviewPlayback=boundaries.nativeStart;
  if(variant!=='stall')c.watchDirectPreviewStart=()=>null;
  c.syncPreviewAudioState=noop;
  c.restorePreviewSourceActions=noop;c.updateDirectPreviewStatus=noop;
  const key=c.recommendationTrackKey(track),old=c.trackPreview,warm=node(),calls=[],events={};
  if(variant==='stall'){
   Object.assign(warm,{readyState:1,networkState:2,buffered:{length:0},pause(){this.paused=true;}});
   c.window.setTimeout=(fn,ms)=>{if(ms===2600)Promise.resolve().then(fn);return 1;};
  }
  for(const player of [old,warm]){
   player.removeEventListener=noop;
   player.addEventListener=noop;
   player.isConnected=player===old;
   player.hasAttribute=k=>Boolean(player.getAttribute(k));
   player.replaceWith=other=>{assert.ok(player.isConnected&&!other.isConnected);other.isConnected=true;player.isConnected=false;};
   player.play=async()=>{
    assert.equal(player,c.trackPreview);assert.ok(player.isConnected);assert.equal(player.src,track.previewUrl);
    calls.push(player===old?'old':'warm');
    if(variant==='stall'&&player===warm){player.paused=false;return new Promise(()=>{});}
    if(variant==='play'||(player===old&&variant!=='both-blocked')){player.paused=false;return;}
    if(variant==='later-vote')c.recommendationPreviewRenderToken++;
    if(variant==='stale-session')c.recommendationSessionGeneration++;
    if(variant==='hidden')c.previewAutoplayRequested=()=>false;
    if(variant==='other-owner')c.activePlayback={type:'dj',generation:++c.playbackGeneration};
    if(variant==='changed-source')player.src=track.previewUrl+'?changed';
    throw Object.assign(new Error('blocked'),{name:'NotAllowedError'});
   };
   player.load=()=>{if(player===warm&&player.src)assert.fail('reloaded buffered media');};
  }
  warm.addEventListener=(name,fn)=>{events[name]=fn;};
  warm.src=track.previewUrl;
  c.prewarmedSwipeAudioByTrack.set(key,warm);c.prewarmedSwipeTrackKeys.add(key);
  const ok=await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration:7,afterTouchGlide:true});
  const retry=['blocked','both-blocked','stall'].includes(variant);
  assert.equal(ok,['play','blocked','stall'].includes(variant),variant);
  assert.deepEqual(calls,retry?['warm','old']:['warm'],variant);
  assert.ok(!c.prewarmedSwipeAudioByTrack.has(key)&&!c.prewarmedSwipeTrackKeys.has(key));
  if(retry){
   assert.equal(c.trackPreview,old);assert.equal(c.reusePreparedSwipeAudio,variant==='stall');
   assert.equal(old.src,track.previewUrl);
   const owner=c.activePlayback;
   await events.pause({target:warm});await events.play({target:warm});
   assert.equal(c.activePlayback,owner);
  }
  if(ok)assert.equal(c.activePlayback.player,c.trackPreview);
  if(variant==='both-blocked')assert.equal(c.previewPlayBtn.dataset.retryReason,'permission');
  if(variant==='other-owner')assert.equal(c.activePlayback.type,'dj');
 }
});

await check('a promoted touch player yields a paint and cannot outlive a superseding player',async()=>{
 for(const replacePlayer of [false,true]){
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.isWebVisualRefreshEnabled=()=>true;c.swipeFeedbackBusy=true;c.currentRecommendation=track;
  c.playbackGeneration=7;c.activePlayback={type:'none',generation:7,state:'stopped'};
  const old=c.trackPreview,warm=node();
  old.isConnected=true;old.hasAttribute=()=>false;old.querySelector=()=>null;
  old.replaceWith=player=>{old.isConnected=false;player.isConnected=true;};
  warm.isConnected=false;warm.src=track.previewUrl;warm.addEventListener=noop;
  c.prewarmedSwipeAudioByTrack.set(c.recommendationTrackKey(track),warm);
  // Simulate a fixed-volume output silenced by the test environment.
  // A delayed native notification belongs to this element, not a new mute.
  c.audioEnabled=true;c.audioUnavailable=false;c.audioVolume=.8;
  c.appliedPreviewVolume={muted:false,volume:.8};
  c.applyAudioMasterVolume=noop;c.updateAudioToggleUi=noop;
  Object.defineProperties(warm,{
   muted:{get:()=>true,set:noop},volume:{get:()=>1,set:noop}
  });
  let paint,expire,delay;
  c.window.requestAnimationFrame=fn=>{paint=fn;return 1;};c.window.cancelAnimationFrame=noop;
  c.window.setTimeout=(fn,ms)=>{expire=fn;delay=ms;return 2;};
  const attempt=c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration:7,afterTouchGlide:true});
  assert.equal(c.trackPreview,warm);
  assert.equal(boundaries.direct.length,0);
  c.adoptNativePreviewVolume();
  assert.equal(c.audioEnabled,true,'a queued volume event must not cancel autoplay during paint');
  assert.deepEqual(plain(c.appliedPreviewVolume),{muted:true,volume:1});
  assert.ok(delay>0&&delay<=18);
  paint();await Promise.resolve();
  assert.equal(delay,0);
  assert.equal(boundaries.direct.length,0);
  if(replacePlayer)c.trackPreview={...warm};
  expire();
  assert.equal(await attempt,!replacePlayer);
  assert.equal(boundaries.direct.length,Number(!replacePlayer));
 }
});
await check('a playing iOS glide commits the recording before paint and only the current owner starts after it',async()=>{
 for(const variant of ['paint','no-frame','next-card','tab-hidden','new-source','other-player','session-ended']) {
  const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>c.trackHasAutomaticDiscoveryPreview(t));
  c.isWebVisualRefreshEnabled=()=>true;
  c.swipeFeedbackBusy=true;
  c.currentRecommendation=track;
  c.playbackGeneration=7;
  c.activePlayback={type:'none',generation:7,state:'stopped'};
  c.trackPreview.hasAttribute=()=>false;
  let paint, expire, delay;
  c.window.requestAnimationFrame=fn=>{paint=fn;return 1;};
  c.window.cancelAnimationFrame=noop;
  c.window.setTimeout=(fn,ms)=>{expire=fn;delay=ms;return 2;};
  const attempt=c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,stoppedGeneration:7,afterTouchGlide:true});
  assert.equal(boundaries.commits.length,1);
  assert.equal(c.trackPreview.src,track.previewUrl);
  assert.equal(boundaries.direct.length,0);
  assert.ok(delay>0&&delay<=18, 'A cold handoff must not wait for another full gesture after a missed frame');
  if(variant!=='no-frame'){
   paint();
   await Promise.resolve();
   assert.equal(boundaries.direct.length,0);
   assert.equal(delay,0);
  }
  if(variant==='next-card')c.currentRecommendation=null;
  if(variant==='tab-hidden')c.previewAutoplayRequested=()=>false;
  if(variant==='new-source')c.trackPreview.src='https://example.invalid/new';
  if(variant==='other-player')c.activePlayback={type:'radio',generation:7,state:'playing'};
  if(variant==='session-ended')c.recommendationSessionGeneration++;
  expire();
  const current=['paint','no-frame'].includes(variant);
  assert.equal(await attempt,current||variant==='tab-hidden',variant);
  paint();expire();
  assert.equal(boundaries.direct.length,Number(current),variant);
 }
});
await check('real Bandcamp-only recording cannot satisfy automatic render by opening an iframe',async()=>{
 for(const row of manualRows){const {c,boundaries}=renderer([row]),track=c.catalog.find(t=>t.artist===row.artist&&t.song===row.song);assert.ok(track);
  c.currentRecommendation=track;assert.equal(c.trackHasEmbeddableBandcampTrack(track),true);
  assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),false,'Opening the actual Bandcamp source is not automatic playback');
  assert.equal(boundaries.embeds.length,0,'Automatic mode cannot succeed through an embed-open boundary');assert.equal(boundaries.artistFallbacks,0);assert.equal(boundaries.direct.length,0);
 }
});
await check('actual automatic selector excludes both real Bandcamp-only rows before presentation',()=>{
 const {c}=runtime(manualRows);const selected=c.pickInstantPrimaryNextTrack(null,'disco_house');
 assert.equal(selected,null,'The real picker must return exhaustion instead of a manual-only embed');
});
await check('manual exact Bandcamp playback remains available independently of the automatic feed',async()=>{
 const {c,boundaries}=renderer(manualRows),track=c.catalog.find(t=>t.artist==='Ian Pooley');c.currentRecommendation=track;
 c.catalogRecordingPlayback.set(track,{recordingId:'bandcamp:658286087'});
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:false}),true);
 assert.equal(boundaries.embeds.length,1);assert.equal(boundaries.embeds[0].source,'bandcamp');
 assert.equal(boundaries.artistFallbacks,0);
});
await check('exact verified direct capability is per recording, never an artist/title blacklist',()=>{
 const {c}=runtime(manualRows);assert.equal(typeof c.trackHasAutomaticDiscoveryPreview,'function');
 for(const track of c.catalog){assert.equal(c.trackHasAutomaticDiscoveryPreview(track),false);const fixture={...track,previewUrl:directRow.preview_url,previewCandidates:[directRow.preview_url],previewChecked:true,previewMissing:false};
  // Synthetic capability fixture only: this does NOT assert that Apple hosts either Bandcamp recording.
  assert.equal(c.trackHasAutomaticDiscoveryPreview(fixture),true,'An exact direct-capability fixture with the same displayed artist/title is not blacklisted');}
});
await check('real verified direct recording with a manual embed retains its direct source',async()=>{
 const {c,boundaries}=renderer([directRow]),track=c.catalog.find(t=>t.artist==='Art of Tones');assert.ok(track);
 track.bandcampTrackId='1123673158';track.bandcampTrackUrl='https://defected.bandcamp.com/track/doin-ya-thang';
 // The extra embed is a provider-boundary fixture; only the original Apple row is the exact recording proof.
 c.currentRecommendation=track;assert.equal(c.trackHasAutomaticDiscoveryPreview(track),true);
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),true);
 assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);assert.equal(boundaries.direct.length,1);
 assert.equal(boundaries.direct[0].source,directRow.preview_url);assert.equal(c.ownedTrackPreviewSource(track),directRow.preview_url);
});
await check('a failed automatic start offers a manual retry only for the same owned recording',async()=>{
 const {c,boundaries}=renderer([directRow]),track=c.catalog[0];c.currentRecommendation=track;
 c.startTrackPreviewPlayback=async()=>{throw Object.assign(new Error('Gesture required'),{name:'NotAllowedError'});};
 let state='';
 c.setPreviewPrimaryPlaybackState=value=>{state=value;c.previewPlayBtn.dataset.playbackState=value;c.previewPlayBtn.disabled=value==='loading';};
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),false,'A retry button is not automatic playback');
 assert.equal(state,'retry');assert.equal(c.previewPlayBtn.disabled,false);assert.equal(c.previewPlayBtn.classList.contains('hidden'),false);
 assert.equal(c.ownedTrackPreviewSource(track,c.trackPreview),directRow.preview_url);
 c.trackPreview.dataset.previewRenderToken='stale-render';c.showAutomaticDiscoveryPreviewFailure(track,true);
 assert.equal(c.previewPlayBtn.classList.contains('hidden'),true,'A stale rendered source must not offer a retry');
 assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);
});
await check('a metadata-only standby timer never retries after progress, pause or loss of ownership',async()=>{
 for(const scenario of ['progress','buffered','paused','seeking','changed','generation','hidden','playing','cold','ready']){
  const {c}=renderer([directRow]),track=c.catalog[0],audio=c.trackPreview;
  c.currentRecommendation=track;
  assert.ok(c.commitTrackPreviewSource(track,directRow.preview_url,c.recommendationPreviewRenderToken));
  const generation=c.playbackGeneration,deadlines=[];
  c.activePlayback={type:'preview',trackKey:c.recommendationTrackKey(track),player:audio,generation,state:'loading'};
  c.window.setTimeout=(fn,ms)=>{deadlines.push({fn,ms});return deadlines.length;};
  Object.assign(audio,{readyState:scenario==='ready'?4:1,currentTime:0,paused:false,addEventListener:noop,removeEventListener:noop});
  const watch=c.watchDirectPreviewStart(audio,generation,{allowLoadGrace:true,preparedSwipe:scenario!=='cold'});
  const standby=deadlines.find(d=>d.ms===2600);
  assert.equal(!!standby,!['cold','ready'].includes(scenario),scenario);
  if(scenario==='progress')audio.readyState=2;
  if(scenario==='buffered')audio.buffered={length:1};
  if(scenario==='paused')audio.paused=true;
  if(scenario==='seeking')audio.seeking=true;
  if(scenario==='changed')c.recommendationPreviewRenderToken++;
  if(scenario==='generation')c.activePlayback={type:'dj',generation:generation+1};
  if(scenario==='hidden')c.previewAutoplayRequested=()=>false;
  if(scenario==='playing')c.activePlayback.state='playing';
  standby?.fn();
  watch.finish({ok:true});
  assert.equal((await watch.promise).ok,true,scenario);
 }
});
await check('late playing event cannot time out a running preview or validate a seek or stale source',async()=>{
 for(const scenario of ['advancing','seeking','replaced','at-resume-point','paused']){
  const {c}=renderer([directRow]),track=c.catalog[0],audio=c.trackPreview;
  c.currentRecommendation=track;
  assert.ok(c.commitTrackPreviewSource(track,directRow.preview_url,c.recommendationPreviewRenderToken));
  const generation=c.playbackGeneration;
  c.activePlayback={type:'preview',trackKey:c.recommendationTrackKey(track),player:audio,generation,state:'loading'};
  let deadline;
  c.window.setTimeout=fn=>{deadline=fn;return 1;};
  audio.addEventListener=audio.removeEventListener=()=>{};
  c.updatePlayingDirectPreviewStatus=()=>{};
  Object.assign(audio,{readyState:4,currentTime:0,paused:false});
  const watch=c.watchDirectPreviewStart(audio,generation,{resumeAt:2,allowLoadGrace:true});
  audio.currentTime=scenario==='at-resume-point'?2:2.4;
  audio.paused=scenario==='paused';
  audio.seeking=scenario==='seeking';
  if(scenario==='replaced')c.recommendationPreviewRenderToken++;
  deadline();
  assert.equal((await watch.promise).ok,scenario==='advancing',scenario);
  if(scenario==='advancing')assert.equal(c.activePlayback.state,'playing');
 }
});
await check('automatic previews with newly loaded data get one bounded startup extension',async()=>{
 for (const scenario of ['no-progress','fetching','paused-fetch','failed-fetch','starts-in-extension','stalls-in-extension']) {
  const {c}=renderer([directRow]),track=c.catalog[0],audio=c.trackPreview;
  c.currentRecommendation=track;audio.readyState=0;
  assert.ok(c.commitTrackPreviewSource(track,directRow.preview_url,c.recommendationPreviewRenderToken));
  const generation=c.playbackGeneration;
  c.activePlayback={type:'preview',trackKey:c.recommendationTrackKey(track),player:audio,generation,state:'loading'};
  const deadlines=[],events=new Map();
  c.window.setTimeout=(callback,ms)=>{deadlines.push({callback,ms});return deadlines.length;};
  audio.addEventListener=(type,fn)=>events.set(type,fn);audio.removeEventListener=type=>events.delete(type);
  const watch=c.watchDirectPreviewStart(audio,generation,{allowLoadGrace:true});
  assert.equal(deadlines[0].ms,8000);
  if(scenario.includes('extension')) audio.readyState=1;
  if(scenario.includes('fetch')) {
   audio.networkState=2; audio.paused=scenario==='paused-fetch';
   if(scenario==='failed-fetch') audio.error={code:2};
  }
  deadlines[0].callback();
  if(['no-progress','paused-fetch','failed-fetch'].includes(scenario)){assert.equal((await watch.promise).ok,false);assert.equal(deadlines.length,1);continue;}
  assert.equal(deadlines[1].ms,4000);assert.equal(c.activePlayback.player,audio);
  const starts=['starts-in-extension','fetching'].includes(scenario);
  if(starts)events.get('playing')();else deadlines[1].callback();
  assert.equal((await watch.promise).ok,starts);
  assert.equal(deadlines.length,2,'A stalled transfer cannot keep extending the deadline');
 }
});
await check('prewarmed key, stale source and failed prepared media never manufacture ready audio',()=>{
 const {c}=runtime(manualRows),track=c.catalog[0],key=c.recommendationTrackKey(track);c.prewarmedSwipeTrackKeys.add(key);
 assert.equal(c.trackHasAutomaticDiscoveryPreview(track),false);
 const direct={...track,previewUrl:directRow.preview_url,previewCandidates:[directRow.preview_url],previewChecked:false,previewMissing:false};
 c.prewarmedSwipeAudioByTrack.set(key,{currentSrc:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/old-source.m4a',readyState:4,error:null});
 assert.equal(c.trackHasAutomaticDiscoveryPreview(direct),false,'Prepared audio for another exact URL cannot bless this source');
 c.prewarmedSwipeAudioByTrack.set(key,{currentSrc:directRow.preview_url,readyState:1,error:null});assert.equal(c.trackHasAutomaticDiscoveryPreview(direct),false);
 c.prewarmedSwipeAudioByTrack.set(key,{currentSrc:directRow.preview_url,readyState:4,error:{code:2}});assert.equal(c.trackHasAutomaticDiscoveryPreview(direct),false);
 c.prewarmedSwipeAudioByTrack.set(key,{currentSrc:directRow.preview_url,readyState:2,error:null});assert.equal(c.trackHasAutomaticDiscoveryPreview(direct),true);
});
await check('artist fallback cannot be laundered by renderer clearing its marker',async()=>{
 const {c,boundaries}=renderer(manualRows),track=c.catalog[0];track.previewUrl=directRow.preview_url;track.previewCandidates=[directRow.preview_url];track.previewChecked=true;track.previewMissing=false;
 track.artistPreviewFallback={artist:'Different fixture recording',song:'Different song',previewUrl:directRow.preview_url};c.currentRecommendation=track;
 assert.equal(c.trackHasReliableAudioPreview(track),true,'Exercise the permissive pre-existing helper, not an unrelated invalid object');
 assert.equal(c.trackHasAutomaticDiscoveryPreview(track),false);
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),false);
 assert.equal(boundaries.commits.length,0);assert.equal(boundaries.direct.length,0);assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);
});
await check('strict style/BPM and known exact recording exclusion survive automatic capability filtering',()=>{
 const {c}=runtime([...manualRows,directRow]);c.lastPrefs.style='disco_house';
 const chosen=c.pickInstantPrimaryNextTrack(null,'disco_house');assert.ok(chosen);assert.equal(chosen.artist,'Art of Tones');assert.equal(chosen.song,'Unstopped');
 assert.equal(c.pickInstantPrimaryNextTrack(null,'techno'),null,'An explicit style cannot widen to obtain automatic audio');
 c.lastPrefs.bpm='180-200';assert.equal(c.pickInstantPrimaryNextTrack(null,'disco_house'),null,'Strict BPM remains strict');c.lastPrefs.bpm='';
 const id=c.catalogTrackRecordingIds(chosen)[0];assert.ok(id,'Actual direct row needs its recording identifier');c.rememberRecordingIdentity(chosen);assert.equal(c.trackBlockedByKnownSignals({...chosen,recordingId:id,song:chosen.song+' (alternate display spelling)'}),true);
 assert.equal(c.pickInstantPrimaryNextTrack(null,'disco_house'),null,'Known direct recording exhaustion cannot reopen a manual embed or repeat a recording');
});
await check('an unavailable automatic source is rejected immediately without a deferred manual or artist retry',async()=>{
 const {c,timers,boundaries}=renderer(),track={artist:'Offline retry fixture',song:'Exact requested recording',style:'disco_house',previewUrl:'',previewCandidates:[],previewChecked:false,previewMissing:false};
 c.currentRecommendation=track;const actual=c.renderPreview,seen=[];c.renderPreview=async(t,o={})=>{seen.push(plain(o));return actual(t,o);};
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true,autoplay:false}),false);
 assert.equal(timers.filter(x=>x.ms===520).length,0,'An automatic source failure must not schedule the legacy deferred manual/fuzzy retry');
 assert.equal(seen.length,1);assert.equal(seen[0].requireAutomaticPlayback,true);
 assert.equal(boundaries.artistFallbacks,0);assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.direct.length,0);
});
await check('explicit automatic contract overrides an exact Library-map exemption; ordinary Library stays manual',async()=>{
 const {c,boundaries}=renderer(manualRows),track=c.catalog[0];c.currentRecommendation=track;c.catalogRecordingPlayback.set(track,{recordingId:'bandcamp:'+track.bandcampTrackId});
 assert.equal(c.automaticDiscoveryPreviewRequired(track,{requireAutomaticPlayback:true}),true);
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),false);assert.equal(boundaries.embeds.length,0);
 assert.equal(c.automaticDiscoveryPreviewRequired(track,{requireAutomaticPlayback:false}),false);
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:false}),true);assert.equal(boundaries.embeds.length,1);
});
await check('authorized owned direct source is eligible only during its authorization interval',()=>{
 const {c}=runtime(),track={artist:'Owned source fixture',song:'Explicitly authorized fixture',style:'disco_house',source:c.AUTHORIZED_PREVIEW_SOURCE};
 c.authorizedPreviewDetails.set(track,{url:'https://licensed.example.invalid/preview.mp3',availableFrom:Date.now()-1000,expiresAt:Date.now()+60000});
 assert.equal(c.trackHasAutomaticDiscoveryPreview(track),true);
 c.authorizedPreviewDetails.set(track,{url:'https://licensed.example.invalid/preview.mp3',availableFrom:Date.now()-1000,expiresAt:Date.now()-1});assert.equal(c.trackHasAutomaticDiscoveryPreview(track),false);
});
await check('disabled-provider URLs cannot qualify as automatic audio despite checked flags',()=>{
 const {c}=runtime(),track={artist:'Disabled source fixture',song:'No disabled provider bypass',style:'disco_house',previewChecked:true,previewMissing:false};
 for(const previewUrl of ['https://cdnt-preview.dzcdn.net/fixture.mp3','http://localhost/api/deezer-preview?id=123','https://bandcamp.com/EmbeddedPlayer/track=3903927132/']){
  track.previewUrl=previewUrl;track.previewCandidates=[previewUrl];assert.equal(c.trackHasAutomaticDiscoveryPreview(track),false,previewUrl);
 }
});
await check('source invalidated after real selection cannot replace the current visible card',()=>{
 const second=rows.find(r=>r.artist==='Cody Currie & Kapote');const {c,boundaries}=renderer([directRow,second]);
 const previous=c.catalog.find(t=>t.artist==='Art of Tones');c.currentRecommendation=previous;c.rememberRecordingIdentity(previous);
 const selected=c.pickInstantPrimaryNextTrack(previous,'disco_house');assert.ok(selected);assert.equal(selected.artist,'Cody Currie & Kapote');
 selected.previewUrl='';selected.previewCandidates=[];selected.previewChecked=false;selected.previewMissing=true;
 assert.equal(c.presentInstantSwipeRecommendation({track:selected,prefs:c.lastPrefs}),false);
 assert.equal(c.currentRecommendation,previous,'A rejected stale candidate cannot leave a partially committed replacement');
 assert.equal(boundaries.direct.length,0);assert.equal(boundaries.embeds.length,0);
});
await check('strict automatic exhaustion never silently restarts the previous heard recording',async()=>{
 const {c,boundaries}=renderer([...manualRows,directRow]);const previous=c.catalog.find(t=>t.artist==='Art of Tones');
 c.currentRecommendation=previous;c.rememberRecordingIdentity(previous);c.firstRecommendationCompleted=true;c.discoveryModeEl={checked:false};
 const visual=[],restores=[];c.renderRecommendation=(track,prefs)=>visual.push({track,prefs:plain(prefs)});c.renderDiscovery=noop;
 c.loadAuthorizedPreviewCatalog=()=>null;c.hydrateExternalDatasetPackInBackground=async()=>null;c.prepareCatalogForFastRecommendation=async()=>null;c.expandCatalogForArtistDepth=async()=>null;
 c.playUiSfx=noop;c.savePreferences=noop;c.scrollResultPanelIntoView=noop;c.applyBpmFallbackMessage=c.applyStyleFallbackMessage=()=>'';
 const restore=c.restoreRecommendationSurfaceSnapshot;c.restoreRecommendationSurfaceSnapshot=(snapshot,options)=>{restores.push(plain(options||{}));return restore(snapshot,options);};
 const result=await c.generateRecommendationFromPrefs({...c.lastPrefs},{preferReadyStylePreview:true,searchBudget:{wait:async run=>typeof run==='function'?run():run,remainingMs:()=>0}});
 assert.equal(result,false,'A strict pool with only known direct audio plus manual-only newcomers is exhausted');
 assert.ok(c.currentRecommendation===null||c.currentRecommendation===previous,'Exhaustion cannot leave a manual incoming card');
 assert.equal(c.styleEl.value,'disco_house');assert.equal(c.lastPrefs.style,'disco_house');
 assert.equal(visual.some(v=>manualRows.some(r=>r.artist===v.track.artist&&r.song===v.track.song)),false,'Manual-only incoming records must never be painted as automatic next cards');
 assert.equal(boundaries.direct.length,0,'Previously accepted/passed preview must not restart on failed selection');assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);
 assert.ok(restores.every(o=>o.restartPreview===false||o.autoplay===false),'Any restored surface must be silent');
});
await check('mapped explicit automatic render retains its active contract through later default recovery',async()=>{
 const {c,boundaries}=renderer([directRow]),track=c.catalog[0];c.currentRecommendation=track;c.catalogRecordingPlayback.set(track,{recordingId:c.catalogTrackRecordingIds(track)[0]});
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),true);
 assert.equal(c.automaticDiscoveryPreviewRequired(track),true,'Default recovery must retain the actual active render contract despite a Library map entry');
 const before=boundaries.direct.length;await c.recoverCurrentPreviewAfterPlaybackIssue('error');
 assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);assert.equal(boundaries.direct.length,before,'Recovery cannot fabricate another exact source or restart the failed one');
 assert.equal(c.automaticDiscoveryPreviewRequired(track),true);
});
await check('explicit automatic chart preview starts owned audio while manual chart preparation stays silent',async()=>{
 const {c,boundaries}=renderer([directRow]),track=c.catalog[0];c.currentRecommendation=track;c.discoverTrendsTrackDetails.set(track,{url:directRow.preview_url});
 assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:true}),true);
 assert.equal(boundaries.direct.length,1,'A ready chart URL without a play attempt is not an automatic preview');
 assert.equal(boundaries.direct[0].source,directRow.preview_url);assert.equal(c.ownedTrackPreviewSource(track),directRow.preview_url);
 const before=boundaries.direct.length;assert.equal(await c.renderPreview(track,{fast:true,requireAutomaticPlayback:false,autoplay:false}),true);assert.equal(boundaries.direct.length,before);
});
await check('a failed automatic render rolls back silently instead of replaying an accepted previous recording',async()=>{
 const second=rows.find(r=>r.artist==='Cody Currie & Kapote'),{c,boundaries}=renderer([directRow,second]);
 const previous=c.catalog.find(t=>t.artist==='Art of Tones'),pending=c.catalog.find(t=>t.artist==='Cody Currie & Kapote');
 c.currentRecommendation=previous;c.rememberRecordingIdentity(previous);c.firstRecommendationCompleted=true;c.discoveryModeEl={checked:false};
 pending.previewChecked=true;pending.previewMissing=false;const restores=[],renders=[];
 c.loadAuthorizedPreviewCatalog=()=>null;c.hydrateExternalDatasetPackInBackground=async()=>null;c.prepareCatalogForFastRecommendation=async()=>null;c.expandCatalogForArtistDepth=async()=>null;
 c.renderDiscovery=noop;c.applyBpmFallbackMessage=c.applyStyleFallbackMessage=()=>'';
 // The local source is ready before actual selection. A simulated media failure
 // revokes it at the DOM presentation boundary; selection and the promise awaited
 // by generateRecommendationFromPrefs remain real, including the failure rollback.
 c.renderRecommendation=track=>{renders.push(track);if(track===pending){pending.previewUrl='';pending.previewCandidates=[];pending.previewChecked=false;pending.previewMissing=true;}};
 c.pickPlayableArtistPreviewFallback=async()=>{boundaries.artistFallbacks+=1;return null;};
 const restore=c.restoreRecommendationSurfaceSnapshot;c.restoreRecommendationSurfaceSnapshot=(snapshot,options)=>{restores.push(plain(options||{}));return restore(snapshot,options);};
 const result=await c.generateRecommendationFromPrefs({...c.lastPrefs},{preferReadyStylePreview:true,searchBudget:{wait:async run=>typeof run==='function'?run():run,remainingMs:()=>0}});await Promise.resolve();
 assert.equal(result,false);assert.ok(renders.includes(pending),'The test must reach the failed-render rollback path');
 assert.ok(restores.length>0,'The previous surface must exercise the real restore path');
 assert.ok(restores.every(o=>o.restartPreview===false||o.autoplay===false),'Failed automatic preparation cannot request playback of the previously heard recording');
 assert.equal(boundaries.direct.length,0,'No previous-song replay may hide a failed next preview');assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);
 assert.ok(c.currentRecommendation===previous||c.currentRecommendation===null);assert.equal(c.lastPrefs.style,'disco_house');
});
await check('automatic error recovery presents one prepared new exact card before its matching native audio',async()=>{
 const second=rows.find(r=>r.artist==='Cody Currie & Kapote'),{c,boundaries}=renderer([directRow,second]);
 const previous=c.catalog.find(t=>t.artist==='Art of Tones');c.currentRecommendation=previous;c.discoveryModeEl={checked:false};
 assert.equal(await c.renderPreview(previous,{fast:true,requireAutomaticPlayback:true}),true);const before=boundaries.direct.length;
 await c.recoverCurrentPreviewAfterPlaybackIssue('error');
 const next=c.currentRecommendation;assert.notEqual(next,previous,'A prepared replacement requires a new visible recording, not another song under the old card');
 assert.equal(next.artist,second.artist);assert.equal(next.song,second.song);assert.equal(next.style,'disco_house');
 assert.equal(c.ownedTrackPreviewSource(next,c.trackPreview),second.preview_url);assert.equal(c.trackPreviewElementMatchesTrack(next),true);
 assert.equal(c.automaticDiscoveryPreviewRequired(next),true);assert.equal(boundaries.direct.length,before+1);
 assert.equal(boundaries.direct.at(-1).track,next);assert.equal(boundaries.direct.at(-1).source,second.preview_url);
 assert.equal(boundaries.embeds.length,0);assert.equal(boundaries.artistFallbacks,0);
 const paintIndex=boundaries.events.findIndex(e=>e.kind==='paint'&&e.track===next),playIndex=boundaries.events.findIndex(e=>e.kind==='audio-start'&&e.track===next);
 assert.ok(paintIndex>=0&&playIndex>paintIndex,'The chronological boundary log must paint the exact new recording before starting its matching audio');
});
const failed=results.filter(r=>!r.passed),digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={kind:'offline-full-app-automatic-feed-contract',startedAt,finishedAt:new Date().toISOString(),sourcePath:sourcePath||'app.js',sourceHash:digest(source),testHash:digest(await readFile(new URL(import.meta.url))),
 dependencyHashes:{runtimeHarness:digest(await readFile(new URL('./app-runtime-test-harness.mjs',import.meta.url))),discoveryModule:digest(await readFile(new URL('../discovery-experience.js',import.meta.url))),discoHouseRows:digest(await readFile(new URL('../data/runtime-catalog-v1/styles/disco_house.json',import.meta.url)))},
 checks:results.length,passed:results.length-failed.length,failed:failed.length,results};
const requestedReport=process.argv.find(a=>a.startsWith('--report='))?.slice('--report='.length)||process.env.SONIC_AUTO_FEED_TEST_REPORT||'';
const reportPath=requestedReport?path.resolve(requestedReport):null;
if(reportPath){await mkdir(path.dirname(reportPath),{recursive:true});await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});}
console.log(JSON.stringify({passed:failed.length===0,checks:results.length,failed:failed.length,sourceHash:report.sourceHash,testHash:report.testHash,reportPath,failureNames:failed.map(x=>x.name)}));
assert.equal(failed.length,0,failed.map(r=>r.name).join('\n'));
