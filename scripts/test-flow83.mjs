import assert from 'node:assert/strict';
import test from 'node:test';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
const setup=()=>{
 const c=createAppRuntimeTestContext();
 c.window.location.protocol="http:";
 c.document.documentElement.dataset.webAudience="true";
 c.currentActiveAppTabName=()=>"discover";
 c.performance={now:()=>0};
 c.currentProfileMusicStyles=()=>[];
 c.styleStronglyDisliked=()=>false;
 c.recommendationContextKey=p=>p.context;
 c.recentSwipeTaste=()=>({styles:new Map(),families:new Map()});
 return c;
};
test("Prioritizes the listening context while looking for a change",()=>{
 const c=setup();
 c.getAllSelectableStyles=()=>['hard_techno','ambient'];
 const rank=context=>c.swipeContinuationStyles('house',true,{bpm:'',context},c.recentSwipeTaste(),['hard_techno'])[0];
 assert.equal(rank(''),'hard_techno');
 assert.equal(rank('foco'),'ambient');
 c.styleStronglyDisliked=s=>s==='ambient';
 assert.equal(rank('foco'),'hard_techno');
});
test("Leave a family for two different heard rejections in this context only",()=>{
 const c=setup();
 c.familyOf=x=>x==='other'?'else':'test';
 c.getAllSelectableStyles=()=>['close','other'];
 const rank=(change=true)=>c.swipeContinuationStyles('source',change,{bpm:'',context:'here'},c.recentSwipeTaste(),['close'])[0];
 const pass=(context,id)=>({context,keys:new Set([id])});
 c.recentHeardPasses.set('source',pass('here','1'));
 c.recentHeardPasses.set('sibling',pass('there','2'));
 assert.equal(rank(),'close');
 c.recentHeardPasses.set('sibling',pass('here','1'));
 assert.equal(rank(),'close');
 c.recentHeardPasses.set('sibling',pass('here','2'));
 assert.equal(rank(),'other');
 assert.equal(rank(false),'close');
 c.recentStyleExits.set('other',1);
 assert.equal(rank(),'close');
});
test("Stable sampling changes between exposures, rejects invalid rows and scores only four",async()=>{
 const c=setup(), prefs={style:'house',context:'active'}, source={style:'house',artist:'A',song:'B'};
 const pool=Array.from({length:12},(_,i)=>({style:'ambient',i}));
 Object.assign(c,{currentRecommendation:source,preparedSwipePreferences:()=>prefs,
 recommendationSessionIsCurrent:()=>true,swipeContinuationStyles:()=>['ambient'],
 similarFallbackStylesFor:()=>['ambient'],preparedSwipeConstraints:()=>({}),
 shouldDeferStyleForTasteMaturity:()=>false,catalogTracksForStyle:()=>pool,
 preparedSwipeAllowed:t=>t.i!==0,prewarmPlaybackCandidates:()=>{},swipePreviewStarting:()=>false});
 c.externalDatasetImportedStyles.add('ambient');
 async function sample(n){
   const scores=[];
   c.swipeStyleExposureCounts.set('house',n);
   c.preparedSwipeScore=t=>{scores.push(t.i);return t.i};
   await c.prepareStyleContinuation(source,prefs,true,false);
   assert.equal(scores.length,4);assert(!scores.includes(0));
   assert.equal(c.swipeContinuation.tracks[0].i,Math.max(...scores));
   return scores.join(',');
 }
 assert.equal(await sample(0),await sample(0));
 const selections=new Set();
 for(let n=0;n<10;n++)selections.add(await sample(n));
 assert(selections.size>=8);
});
test("The foreground yields promptly and a navigation cancels stale work",async()=>{
 const c=setup(),prefs={style:'house',context:'here'};
 c.currentRecommendation={style:'house'};c.preparedSwipePreferences=()=>prefs;
 c.recommendationSessionIsCurrent=()=>true;
 c.swipeContinuationStyles=()=>['ambient'];
 c.similarFallbackStylesFor=()=>['ambient'];
 c.preparedSwipeConstraints=()=>({});
 let n=0; c.performance={now:()=>n+=3};
 const times=[];
 c.swipeFeedbackBusy=true;
 c.window.setTimeout=(fn,ms)=>{times.push(ms);c.currentActiveAppTabName=()=>'tv';fn()};
 await c.prepareStyleContinuation(c.currentRecommendation,prefs,true,false);
 assert.deepEqual(times,[0]);assert.equal(c.swipeContinuation.tracks.length,0);
});
test("Compositor path and fallback finish at the same location on either side",()=>{
 const c=setup(),host={appendChild(){},isConnected:true};
 const element={animate(){},parentElement:host,offsetWidth:300,offsetHeight:300,offsetTop:0,
 classList:{contains:()=>true},style:{getPropertyValue:k=>k==='--swipe-x'?String(element.offsetLeft-10):'0'}};
 c.topSwipeCard=element;
 c.topSwipeArtworkRequest=null;
 c.isWebVisualRefreshEnabled=()=>true;
 c.clearSwipeVisualGhosts=()=>{};
 c.buildSwipeExitGhost=()=>({style:{},classList:{remove(){},add(){}},setAttribute(){},remove(){}});
 c.window.getComputedStyle=()=>({getPropertyValue:()=>''});
 let captured;
 c.animateSwipeAfterPaint=(ghost,frames,opts,clock)=>{captured={frames,opts,clock};throw Error('frames captured')};
 for(const dir of ['like','pass']){
  const sign=dir==='like'?1:-1;
  element.offsetLeft=10+sign*80;
  c.window.CSS={supports:()=>true};
  assert.throws(()=>c.animateTopSwipeExit(dir,.5),/frames captured/);
  assert.equal(captured.clock,'compositor');
  const destination=element.offsetLeft+parseFloat(captured.frames[1].translate);
  assert.equal(destination,10+sign*285);
  c.window.CSS.supports=()=>false;
  assert.throws(()=>c.animateTopSwipeExit(dir,.5),/frames captured/);
  assert.equal(parseFloat(captured.frames[1].left),destination);
  assert.equal(captured.clock,'frames');
 }
 c.window.matchMedia=()=>({matches:true});
 captured=null; c.animateTopSwipeExit('pass');c.animateTopSwipeEntry({});
 assert.equal(captured,null);
});
