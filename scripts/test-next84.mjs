import assert from 'node:assert/strict';
import test from 'node:test';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';

function fixture(){
 const c=createAppRuntimeTestContext();
 c.window.location.protocol='http:';
 c.document.documentElement.dataset.webAudience='true';
 c.currentActiveAppTabName=()=> 'discover';
 c.currentAuthUser={mode:'login',username:'test-only'};
 c.styleEl={options:Object.keys(c.STYLE_BPM_RULES).map(value=>({value,text:value})),value:''};
 c.discoveryModeEl={checked:true};c.bpmEl={value:''};
 c.canUseMusicDiscovery=()=>true;
 c.trackPreviewElementMatchesTrack=t=>t===c.currentRecommendation;
 const get=style=>c.catalog.find(t=>t.style===style&&c.trackHasAutomaticDiscoveryPreview(t));
 let i=0;
 const play=(track,seconds,opts={})=>{
    c.currentRecommendation=track;
    c.lastPrefs={...c.prefsFromManualControls(),style:track.style};
    c.recommendationPreviewRenderToken++;
    const src='blob:http://localhost/test'+(++i);
    let played=0;
    c.trackPreview={src,currentSrc:src,volume:1,muted:false,paused:false,seeking:false,readyState:4,
      dataset:{previewRenderToken:String(c.recommendationPreviewRenderToken)},duration:30,
      played:{length:1,start:()=>0,end:()=>played},...opts};
    c.activePlayback={type:'preview',player:c.trackPreview,state:'playing'};
    c.sampleDirectPreviewListening();
    played=seconds;
    c.sampleDirectPreviewListening();
    return c.nextPreviewHint(track,c.prefsFromManualControls());
 };
 const track=(artist,style='house',energy='high')=>({artist,song:'Title '+artist,style,energy});
 return {c,play,track,get,profile:()=>c.nextPreviewProfile(c.prefsFromManualControls())};
}
test('only advancing audible ranges count, including after the original vote threshold',()=>{
 const {c,play,track}=fixture(), t=track('A');
 for(const opts of [{volume:0},{muted:true},{paused:true},{seeking:true},{readyState:1},{error:{}},{currentSrc:'x'},{dataset:{}}])assert.equal(play(t,2,opts),null);
 for(const n of [.15,1,4.5,10])assert.equal(play(t,n),null);
 assert.equal(play(t,1.2).short,true);assert.equal(play(t,4).short,true);
 assert.equal(play(t,15).short,false);assert.equal(play(t,8,{duration:10}).short,false);
 assert.equal(play(t,0,{currentTime:29}),null);
 assert.equal(play({...t,artistPreviewFallback:true},2),null);
 play(t,2);c.activePlayback=null;assert.equal(c.nextPreviewHint(t,{}),null);
});
test('only successful Other track changes commit, once per artist and recording, no training or library write',async()=>{
 const {c,play,track,profile}=fixture();
 const a=track('A'),b=track('B'),d=track('D');
 const original=[c.userStats.swipeTrainingSignals,c.likedTrackHistory.length,c.dislikedTrackHistory.length];
 let observed;
 c.selectPrimaryRecommendation=async(o,h)=>{observed=h;c.currentRecommendation=d;return true};
 play(a,2);assert(await c.runPrimaryRecommendationAction());assert(observed?.short);
 assert.equal(c.nextPreviewHints.length,1);
 play({...a,song:'Another'},3);await c.runPrimaryRecommendationAction();assert.equal(c.nextPreviewHints.length,1);
 assert.equal(profile().cool('house'),false);
 play(b,2);await c.runPrimaryRecommendationAction();assert(profile().cool('house'));
 assert.deepEqual([c.userStats.swipeTrainingSignals,c.likedTrackHistory.length,c.dislikedTrackHistory.length],original);
 assert.equal(c.adaptiveModel.dislikedStyles.size,0);assert.equal(c.rejectedArtists.size,0);
 c.resetSwipeFamilyPasses('deep_house');assert.equal(profile(),null);
});
test('no cue when search fails or only the controls, session, or tab change',async()=>{
 const {c,play,track}=fixture();
 const a=track('A'),b=track('B');
 for(const mode of ['fail','unchanged','session','tab','filter','surprise','auto','retry','initial','locked','already-busy']){
   play(a,2);c.currentActiveAppTabName=()=> 'discover';c.discoveryModeEl.checked=mode!=='locked';c.recommendationRunBusy=mode==='already-busy';
   c.selectPrimaryRecommendation=async()=>{
     if(mode==='session')c.recommendationSessionGeneration++;
     if(mode==='tab')c.currentActiveAppTabName=()=> 'tv';
     if(mode==='filter')c.contextEl={value:'foco'};
     if(mode!=='unchanged')c.currentRecommendation=b;
     return mode!=='fail';
   };
   const options=['surprise','auto','retry'].includes(mode)?{source:mode}:mode==='initial'?{initialRunner:()=>{}}:{};
   await c.runPrimaryRecommendationAction(options);
   assert.equal(c.nextPreviewHints.length,0,mode);
 }
});
test('scoped, short-lived signals use independent artist and recording keys',()=>{
 const {c,play,track,profile}=fixture();
 const a=play(track('A'),2),b=play(track('B'),2);
 c.nextPreviewHints=[a,{...b,keys:a.keys}];assert(!profile().cool('house'));
 c.nextPreviewHints=[a,b];assert(profile().cool('house'));
 c.contextEl={value:'foco'};assert.equal(profile(),null);c.contextEl.value='';
 for(let i=0;i<7;i++)c.registerSwipeStyleExposure('ambient');
 assert.equal(profile(),null);
 c.nextPreviewHints=[{...a,time:Date.now()-900001}];assert.equal(profile(),null);
 c.nextPreviewHints=[a];c.recommendationSessionGeneration++;assert.equal(profile(),null);
 c.clearDiscoveryHints();assert.equal(c.nextPreviewHints.length,0);
});
test('a long listen favors a new sibling, a single short one is neutral, a mixed run is not fatigue',()=>{
 const {c,play,track,profile}=fixture();
 const long=play(track('A'),14);
 c.nextPreviewHints=[long];assert(profile().score('deep_house')>profile().score('techno'));
 c.swipeStyleExposureCounts.set('deep_house',1);assert.equal(profile().score('deep_house'),0);
 c.nextPreviewHints=[play(track('B'),2)];assert.equal(profile().score('house','high'),0);
 c.nextPreviewHints.push(play(track('C'),2),long);assert(!profile().cool('house'));
});
test('three short listens across sibling styles take a break, but a pinned style does not change',()=>{
 const {c,play,track,profile}=fixture();
 c.nextPreviewHints=[play(track('A'),2),play(track('B'),2),play(track('C','deep_house'),2)];
 assert(profile().cool('tech_house'));assert(!profile().cool('techno'));
 c.styleEl.value='house';assert.equal(profile(),null);
 c.nextPreviewHints=[play(track('A'),2),play(track('B'),2)];
 assert(!profile().cool('house'));assert(profile().score('house','high')<profile().score('house','low'));
 c.energyEl={value:'high'};c.nextPreviewHints=[play(track('A'),2),play(track('B'),2)];
 assert.equal(profile().score('house','high'),0);
});
test('real primary action re-ranks the warm candidates inside the click and preserves the last eligible fallback',async()=>{
 const {c,play,track,get}=fixture(),same=get('house'),alt=get('liquid_dnb');
 c.nextPreviewHints=[play(track('A'),2)];
 const source=track('B');play(source,2);
 const prefs=c.preparedSwipePreferences();
 c.preparedSwipeContext=c.recommendationSessionGeneration+'|'+c.recommendationContextKey(prefs);
 c.preparedSwipeTracks=[same,alt];c.preparedSwipeVoteScore=t=>t===same?20:1;
 assert.equal(c.pickPreparedSwipeTrack(source,false,'','').track,same);
 c.presentInstantSwipeRecommendation=({track})=>{c.currentRecommendation=track;return true};
 const action=c.runPrimaryRecommendationAction();
 assert.equal(c.currentRecommendation,alt);
 assert(await action);assert.equal(c.nextPreviewHints.length,2);
 c.currentRecommendation=source;c.preparedSwipeTracks=[same];
 assert.equal(c.pickPreparedSwipeTrack(source,false,'','').track,same);
});
test('early and cold Next do not require a prepared deck, respect explicit filters and avoid repeats',()=>{
 const {c,play,track,get}=fixture(),same=get('house'),alt=get('liquid_dnb'),source=track('B');
 c.nextPreviewHints=[play(track('A'),2),play(source,2)];
 c.pickAuthorizedPreviewTrack=()=>null;
 c.catalog=[same,alt];c.catalogIndexLength=-1;
 assert.equal(c.pickInstantPrimaryNextTrack(source),alt);
 for(let i=0;i<6;i++)c.seenTrackKeysMemory.add('seen'+i);
 c.suggestionQueueTracks=[same,alt];
 assert.equal(c.pickInstantPrimaryNextTrack(source),alt);
 assert.equal(c.pickInstantPrimaryNextTrack(source,'house'),same);
 c.seenArtistsMemory.add(c.artistMatchKey(alt.artist));
 assert.equal(c.pickInstantPrimaryNextTrack(source),same);
});

test('an explicit heard pass overrides a long-listen bonus without training from an audio error',()=>{
 const {c,play,track,profile}=fixture();
 c.nextPreviewHints=[play(track('A'),13)];
 c.recordStylePass(track('B','deep_house'),'preview_issue');
 assert(profile().score('tech_house')>0);
 c.recordStylePass(track('C','deep_house'),'taste_mismatch');
 assert.equal(profile(),null);
});
test('Other track keeps a small window and respects muted playback even after a valid interval',async()=>{
 const {c,play,track}=fixture();
 c.selectPrimaryRecommendation=async()=>{c.currentRecommendation=track('new');return true};
 for(let i=0;i<9;i++){
    play(track('artist '+i),2);
    await c.runPrimaryRecommendationAction();
 }
 assert.equal(c.nextPreviewHints.length,6);
 const before=c.nextPreviewHints;
 play(track('muted'),2);c.trackPreview.muted=true;
 await c.runPrimaryRecommendationAction();assert.equal(c.nextPreviewHints,before);
});
