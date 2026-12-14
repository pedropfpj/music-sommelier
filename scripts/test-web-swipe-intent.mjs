import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startTestPreviewServer} from './test-preview-server.mjs';

// Gesture presentation/dispatch contract only. completeSwipeFeedback is replaced
// by a direction recorder: NO real vote persistence, next selection or audio.
const requested=process.argv[2]||'both';assert.ok(['both','webkit','chromium'].includes(requested));
const engines=requested==='both'?['webkit','chromium']:[requested],sourceMode=process.argv.includes('--source'),naturalOnly=process.argv.includes('--natural-only');
const root=fileURLToPath(new URL('../',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex');
const output=path.resolve(process.env.SONIC_SWIPE_INTENT_REPORT||path.join(root,'.vercel/swipe-intent-20261214',new Date().toISOString().replaceAll(':','-')+'.json'));
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,'',{flag:'wx'});
const files=['app.js','app.min.js','index.html','web-swipe.css','web-visual-refresh.css','scripts/test-web-swipe-intent.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await fs.readFile(path.join(root,f)))])));
const sourceFile=process.env.SONIC_SWIPE_APP_PATH||path.join(root,sourceMode?'app.js':'app.min.js');
const expectedApp=await fs.readFile(sourceFile);
const pw=await import(process.env.SONIC_PLAYWRIGHT_MODULE||'playwright'),server=await startTestPreviewServer(),origin=server.baseUrl;
const report={kind:'reversible-swipe-intent-ui-contract',startedAt:new Date().toISOString(),mode:sourceMode?'source-served-as-app.min.js':'canonical-bundle',sourceFile,naturalOnly,expectedAppSha256:sha(expectedApp),sourceHashes,viewport:{width:402,height:716},plannedCases:engines.reduce((n,e)=>n+(naturalOnly?0:7+(e==='chromium'?7:0))+naturalGestureSpecs(e).length,0),cases:[],appAssets:[],pageErrors:[],passed:false,
  limitations:['Actual eligible catalog rendering, generated cover, offline providers and an isolated completeSwipeFeedback direction spy. No real feedback persistence, recommendation selection or audio claim.','WebKit/Chromium mouse and Chromium CDP trusted touch are separate input scopes; no physical iPhone/Safari or FPS claim.','One synthetic mouse pointercancel case supplements genuine CDP touchCancel and real Escape. Long-title case is synthetic presentation text, not a catalog recording identity.']};
const save=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');let browser,context,page,current;const assetJobs=[];
const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function snapshot(){return page.evaluate(()=>{
  const s=getComputedStyle(topSwipeCard),m=new DOMMatrixReadOnly(s.transform==='none'?undefined:s.transform),art=topSwipeCard.querySelector('.swipe-hero-art');
  const opacity=selector=>{const n=art.querySelector(selector);if(!n)throw Error('Missing live intention layer '+selector);const c=getComputedStyle(n),r=n.getBoundingClientRect();return{opacity:Number(c.opacity),display:c.display,visibility:c.visibility,width:r.width,height:r.height};};
  return{key:recommendationTrackKey(currentRecommendation),likes:likedTrackHistory.map(likedTrackKeyFromEntry),passes:dislikedTrackHistory.map(likedTrackKeyFromEntry),calls:[...window.__swipeIntent.calls],drag:Boolean(swipeDragState),locked:Boolean(swipeDragState?.locked),captured:swipeDragState?topSwipeCard.hasPointerCapture(swipeDragState.pointerId):false,
    pointerId:swipeDragState?.pointerId,dx:swipeDragState?.dx||0,x:m.m41,y:m.m42,angle:Math.atan2(m.b,m.a)*180/Math.PI,thresholds:swipeThresholds(topSwipeCard),width:topSwipeCard.offsetWidth,outlineWidth:parseFloat(s.outlineWidth),outlineStyle:s.outlineStyle,paintedOutlineWidth:['none','hidden'].includes(s.outlineStyle)?0:parseFloat(s.outlineWidth),focusVisible:topSwipeCard.matches(':focus-visible'),like:opacity('.swipe-stamp-like'),pass:opacity('.swipe-stamp-pass'),busy:swipeFeedbackBusy,likeEnabled:!topSwipeLikeBtn.disabled,passEnabled:!topSwipePassBtn.disabled,previewSrc:trackPreview.getAttribute('src'),previewPaused:trackPreview.paused,scrollY};
});}
function unchanged(a,b,label){assert.equal(b.key,a.key,label+': card changed');assert.deepEqual(b.likes,a.likes,label+': likes changed');assert.deepEqual(b.passes,a.passes,label+': passes changed');assert.equal(b.previewSrc,a.previewSrc,label+': media source changed');assert.equal(b.busy,false,label+': feedback became busy');}
function noDispatch(state,label){assert.equal(state.calls.length,0,label+': committed before release');}
function zeroIntent(state,label){assert.ok(state.like.opacity<=.01&&state.pass.opacity<=.01,label+': stale intention remains');}
async function centered(){await page.waitForFunction(()=>{const c=getComputedStyle(topSwipeCard),m=new DOMMatrixReadOnly(c.transform==='none'?undefined:c.transform);return !swipeDragState&&Math.abs(m.m41)<.25&&Math.abs(m.m42)<.25;},null,{timeout:1600});const s=await snapshot();zeroIntent(s,'recenter');assert.ok(s.likeEnabled&&s.passEnabled);return s;}
async function present(index,long=false,reduced=false){
  await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
  await page.evaluate(({index,cover,long})=>{
    if(swipeDragState)finishSwipePointer(null,true);resetSwipeCardPosition();window.__swipeIntent.calls=[];window.__swipeIntent.events=[];
    stopPlaybackForFeedbackTransition('swipe_intent_ui_fixture');const pool=CURATED_FRIENDLY_OPENING_TRACKS.filter(isTrackEligibleForRecommendation),base=pool[index%pool.length];if(!base)throw Error('No eligible recording fixture');
    const track={...base,coverArtUrl:cover,coverUrl:cover,imageUrl:'',artistImageUrl:'',artistImageSource:''};setActiveAppTab('discover');
    restoreRecommendationSurfaceSnapshot({track,prefs:normalizeRecommendationPrefs({style:track.style}),discovery:null},{restartPreview:false});firstRecommendationCompleted=true;
    if(long){const text={artist:'Lisa Lashes',song:'We Came, We Saw... (Hannah Laing Remix)',label:'We Came, We Saw... (Hannah Laing Remix) - Single',style:'hard_dance',bpm:0,energy:'',vibe:'',vocals:'',coverArtUrl:cover,coverUrl:cover};currentRecommendation=text;updateSwipeFeedbackCard(text,normalizeRecommendationPrefs({style:text.style}));}
  },{index,cover:origin+'/__intent_cover.svg',long});
  await page.locator('#topSwipeCard .swipe-hero-art').scrollIntoViewIfNeeded();await page.waitForTimeout(250);
  await page.waitForFunction(()=>!topSwipeCard.getAnimations().some(a=>a.playState==='running'||a.playState==='paused'),null,{timeout:2500});
  if(await page.locator('#privacyEssentialBtn').isVisible())await page.locator('#privacyEssentialBtn').click();
  // Genuine keyboard modality must retain its idle focus indication. The
  // subsequent pointer gesture must suppress that outline, not remove keyboard
  // accessibility globally. Recalculate the gesture point after focus scrolling.
  await page.keyboard.press('Tab');await page.locator('#topSwipeCard').focus();await settle();
  const idleFocus=await snapshot();assert.ok(idleFocus.focusVisible&&Math.abs(idleFocus.outlineWidth-2)<=.1&&idleFocus.outlineStyle!=='none','Keyboard focus must keep its2px idle outline');
  await page.locator('#topSwipeCard .swipe-hero-art').scrollIntoViewIfNeeded();await settle();
  const point=await page.locator('#topSwipeCard .swipe-hero-art').evaluate(n=>{const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);return{x,y,hit:!!h?.closest('#topSwipeCard'),target:h?.tagName+'#'+h?.id};});assert.ok(point.hit,'Gesture must start on the actual card');
  const before=await snapshot();assert.ok(before.previewPaused&&!before.previewSrc,'UI fixture must have no active preview');zeroIntent(before,'initial');return{point,before,idleFocus:{focusVisible:idleFocus.focusVisible,outlineWidth:idleFocus.outlineWidth,outlineStyle:idleFocus.outlineStyle}};
}
function driver(kind,point,cdp){
  const touch=(x,y,id=0)=>({x,y,id,radiusX:2,radiusY:2,force:1});let dx=0,dy=0;
  return{kind,async down(){if(kind==='touch')await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch(point.x,point.y)]});else{await page.mouse.move(point.x,point.y);await page.mouse.down();}},
    async move(x,y=3,waitMs=120){dx=x;dy=y;if(kind==='touch')await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touch(point.x+x,point.y+y)]});else await page.mouse.move(point.x+x,point.y+y,{steps:3});if(waitMs)await page.waitForTimeout(waitMs);},
    async up(){if(kind==='touch')await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.mouse.up();await settle();},
    async rapidRetreat(){assert.equal(kind,'touch');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch(point.x,point.y)]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touch(point.x+140,point.y)]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touch(point.x+80,point.y)]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();},
    async cancel(){if(kind==='touch')await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});else{await page.evaluate(()=>{const id=swipeDragState.pointerId;topSwipeCard.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:id,pointerType:'mouse'}));});await page.mouse.up();}},
    async secondTouch(){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch(point.x+dx,point.y+dy),touch(point.x+55,point.y+12,1)]});}
  };
}
async function recordEvents(start=0){return page.evaluate(start=>window.__swipeIntent.events.slice(start),start);}
async function sample(dx,before,reduced=false){const s=await snapshot();unchanged(before,s,'held gesture');noDispatch(s,'held gesture');assert.ok(s.drag&&s.locked&&s.captured,'Active gesture must retain capture');assert.ok(s.paintedOutlineWidth<=.01,'An active pointer gesture must have no painted card outline');assert.ok(Math.abs(s.x-dx)<=2,'Card must follow current pointer displacement');assert.ok(Math.abs(s.thresholds.width-before.thresholds.width)<=.1&&Math.abs(s.thresholds.release-before.thresholds.release)<=.1,'Rotation must not change the release threshold');assert.ok(Math.abs(s.angle)<=(reduced?0.1:7.1));return s;}
async function reverseRelease(engine,kind,index,{long=false,reduced=false,hold=true}={}){
  const {point,before,idleFocus}=await present(index,long,reduced),cdp=kind==='touch'?await context.newCDPSession(page):null,d=driver(kind,point,cdp);current={engine,input:kind==='touch'?'CDP trusted touch':'Playwright mouse',name:long?'long-title-reversal':reduced?'reduced-motion-reversal':'hold-reverse-release-left',before,idleFocus,point,samples:[]};report.cases.push(current);
  await d.down();current.started=await snapshot();assert.ok(current.started.drag&&current.started.paintedOutlineWidth<=.01,'Pointer-down must suppress the keyboard outline');for(const dx of [20,50,110]){await d.move(dx);current.samples.push(await sample(dx,before,reduced));}
  const [low,mid,high]=current.samples;assert.ok(mid.like.opacity>low.like.opacity+.01&&high.like.opacity>mid.like.opacity+.01&&high.like.opacity>.4,'Like indication must increase continuously with rightward displacement');assert.ok(current.samples.every(s=>s.pass.opacity<=.01));
  if(hold){const started=Date.now();await page.waitForTimeout(2600);current.holdMs=Date.now()-started;current.afterHold=await sample(110,before,reduced);assert.ok(current.holdMs>=2500);}
  await page.screenshot({path:output.replace(/\.json$/,'')+`-${engine}-${kind}-${index}-right.png`});
  for(const dx of [50,0,-50,-110]){await d.move(dx);current.samples.push(await sample(dx,before,reduced));}
  const center=current.samples[4],leftLow=current.samples[5],leftHigh=current.samples[6];zeroIntent(center,'direction reversal center');assert.ok(leftHigh.pass.opacity>leftLow.pass.opacity+.01&&leftHigh.pass.opacity>.4&&leftHigh.like.opacity<=.01,'Reversing must replace like with pass, never retain both');
  await page.screenshot({path:output.replace(/\.json$/,'')+`-${engine}-${kind}-${index}-left.png`});await d.up();current.after=await snapshot();unchanged(before,current.after,'dispatch spy');assert.deepEqual(current.after.calls.map(c=>c.direction),['pass'],'Release must dispatch exactly the final direction once');assert.equal(current.after.drag,false);current.events=await recordEvents();assert.ok(current.events.length&&current.events.every(e=>e.trusted&&e.pointerType===kind));current.passed=true;await cdp?.detach();
}
async function canceled(engine,kind,index,reason){
  const {point,before,idleFocus}=await present(index),cdp=kind==='touch'?await context.newCDPSession(page):null,d=driver(kind,point,cdp);current={engine,input:kind==='touch'?'CDP trusted touch':'Playwright mouse',name:reason==='vertical'&&kind==='touch'?'reserved-card-vertical-no-vote':reason,before,idleFocus,point};report.cases.push(current);
  if(reason==='escape')await page.locator('#topSwipeCard').focus();await d.down();current.started=await snapshot();assert.ok(current.started.drag,'Cancellation must begin with a real active pointer');assert.ok(current.started.paintedOutlineWidth<=.01,'Pointer-down must suppress the keyboard outline');
  if(reason==='vertical'){await d.move(3,-95);await d.up();}
  else if(reason==='recenter'){await d.move(110);current.during=await sample(110,before);for(const x of [-110,10])await d.move(x);await d.up();}
  else if(reason==='multitouch'){await d.move(40);current.during=await sample(40,before);await d.secondTouch();await d.up();}
  else{await d.move(110);current.during=await sample(110,before);if(reason==='escape'){await page.keyboard.press('Escape');await d.up();}else await d.cancel();}
  current.after=await centered();unchanged(before,current.after,'canceled gesture');noDispatch(current.after,'canceled gesture');current.events=await recordEvents();
  if(kind==='touch')assert.ok(current.events.length&&current.events.every(e=>e.trusted&&e.pointerType==='touch'));
  if(reason==='vertical'&&kind==='touch'){
    assert.ok(Math.abs(current.after.scrollY-before.scrollY)<=1,'Vertical touch inside the reserved card must not scroll the page');
    const down=current.events.find(e=>e.type==='pointerdown'),up=current.events.find(e=>e.type==='pointerup'&&e.pointerId===down?.pointerId);
    assert.ok(down&&up,'Reserved-card vertical control needs a real trusted release');
    assert.ok(current.events.some(e=>e.type==='pointermove'&&e.pointerId===down.pointerId&&e.clientY-down.clientY<=-80),'The vertical path must actually reach the app');
    assert.equal(current.events.some(e=>e.type==='pointercancel'),false,'A reserved-card vertical touch must be canceled by the app, without UA takeover');
  }
  if(reason==='pointercancel'&&kind==='mouse')current.cancellationIsSynthetic=true;
  current.passed=true;await cdp?.detach();
}
async function outsideScrollAndRecover(engine,index){
  const {before,idleFocus}=await present(index),cdp=await context.newCDPSession(page);
  current={engine,input:'CDP trusted touch',name:'outside-card-vertical-scroll-and-horizontal-recovery',before,idleFocus};report.cases.push(current);
  try{
    const point=await page.locator('#topSwipeCard .swipe-hero-art').evaluate(n=>{
      const r=n.getBoundingClientRect(),x=8,y=r.top+r.height/2,h=document.elementFromPoint(x,y);
      return{x,y,target:h?.tagName+'#'+h?.id,insideCard:!!h?.closest('#topSwipeCard'),viewportHeight:innerHeight};
    });
    assert.ok(!point.insideCard&&point.y>115&&point.y<point.viewportHeight-8,'Ordinary scroll must start in the visible gutter outside the reserved card');current.point=point;
    await page.evaluate(()=>{window.__swipeIntent.observeOutsideTouch=true;});
    const d=driver('touch',point,cdp);await d.down();
    for(const [dx,dy]of [[2,-30],[3,-65],[3,-105]])await d.move(dx,dy,16);
    await d.up();await page.waitForFunction(y=>scrollY>y+8,before.scrollY,{timeout:1600});
    current.afterScroll=await centered();unchanged(before,current.afterScroll,'Outside-card vertical scroll');noDispatch(current.afterScroll,'Outside-card vertical scroll');
    current.scrollEvents=await recordEvents();assert.ok(current.scrollEvents.length&&current.scrollEvents.every(e=>e.trusted&&e.pointerType==='touch'));
    assert.ok(current.scrollEvents.some(e=>e.type==='pointerdown')&&current.scrollEvents.some(e=>e.type==='pointercancel'),'Outside-card scroll must observe genuine UA cancellation');
    assert.ok(current.afterScroll.scrollY>before.scrollY+8,'The page must retain ordinary vertical scrolling outside the card');
    await page.evaluate(()=>{window.__swipeIntent.observeOutsideTouch=false;window.__swipeIntent.events=[];});
    const recoveryPoint=await page.locator('#topSwipeCard .swipe-hero-art').evaluate(n=>{
      const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,h=document.elementFromPoint(x,y);
      return{x,y,insideCard:!!h?.closest('#topSwipeCard'),viewportHeight:innerHeight};
    });
    assert.ok(recoveryPoint.insideCard&&recoveryPoint.y>8&&recoveryPoint.y<recoveryPoint.viewportHeight-8,'Recovery must hit the same actual visible card after scrolling');
    const recovery=driver('touch',recoveryPoint,cdp),path=[[30,2],[80,5],[130,9]];current.recoveryPoint=recoveryPoint;current.recoveryPath=path;
    // No present(), restore, vote button or history reset after the UA cancel.
    await recovery.down();for(const [dx,dy]of path)await recovery.move(dx,dy,16);await recovery.up();
    current.after=await snapshot();current.events=await recordEvents();unchanged(before,current.after,'Unassisted recovery dispatch spy');assert.equal(current.after.drag,false,'Recovery release must clear pointer state');
    assert.deepEqual(current.after.calls.map(c=>c.direction),['like'],'Recovery must dispatch one horizontal choice');assert.equal(current.after.calls[0].key,before.key);
    assert.ok(current.events.length&&current.events.every(e=>e.trusted&&e.pointerType==='touch'));
    assert.equal(current.events.some(e=>e.type==='pointercancel'),false);assert.equal(current.events.filter(e=>e.type==='pointerdown').length,1);assert.equal(current.events.filter(e=>e.type==='pointerup').length,1);
    let pathIndex=0;for(const e of current.events.filter(e=>e.type==='pointermove')){const expected=path[pathIndex];if(expected&&Math.abs(e.clientX-recoveryPoint.x-expected[0])<=1&&Math.abs(e.clientY-recoveryPoint.y-expected[1])<=1)pathIndex++;}
    assert.equal(pathIndex,path.length,'Every recovery path point must actually arrive');current.passed=true;
  }finally{await page.evaluate(()=>{window.__swipeIntent.observeOutsideTouch=false;});await cdp.detach();}
}
async function touchReturn(engine,index,rapid){
  const {point,before,idleFocus}=await present(index),cdp=await context.newCDPSession(page),d=driver('touch',point,cdp);
  current={engine,input:'CDP trusted touch',name:rapid?'rapid-same-side-retreat-release':'return-center-while-held',before,idleFocus,point};report.cases.push(current);
  try{
    // Sequential CDP acknowledgements preserve both moves. No evaluations,
    // snapshots, frame waits or clock stubs separate these trusted events.
    // Final80 replaces the initial50px fixture: measured velocity must still
    // exercise the old net-displacement flick, below the real release distance.
    if(rapid)current.rapidFixture={outwardDx:140,finalDx:80,previousFixtureFinalDx:50,legacyFlickThreshold:.55,minimumExercisedVelocity:.60};
    if(rapid)await d.rapidRetreat();else{await d.down();await d.move(140,0,0);await d.move(0,0,0);}
    if(!rapid){
      await page.waitForTimeout(300);current.held=await sample(0,before);zeroIntent(current.held,'held at original center');
      assert.ok(Math.abs(current.held.x)<.25&&Math.abs(current.held.y)<.25,'Card must return to its original center before pointerup');
    }
    if(!rapid)await d.up();current.events=await recordEvents();
    assert.ok(current.events.length&&current.events.every(e=>e.trusted&&e.pointerType==='touch'),'Return case requires trusted touch events');
    const down=current.events.find(e=>e.type==='pointerdown'),up=current.events.find(e=>e.type==='pointerup'&&e.pointerId===down?.pointerId);
    assert.ok(down&&up,'Return case requires real pointerdown and pointerup');current.pointerElapsedMs=up.at-down.at;
    if(rapid){
      const sequence=current.events.filter(e=>e.pointerId===down.pointerId&&['pointerdown','pointermove','pointerup'].includes(e.type));
      current.rapidPathExercised=sequence.length===4&&sequence.map(e=>e.type).join(',')==='pointerdown,pointermove,pointermove,pointerup'&&
        [0,140,80,80].every((dx,i)=>Math.abs(sequence[i].clientX-point.x-dx)<=1&&Math.abs(sequence[i].clientY-point.y)<=1);
      assert.ok(current.rapidPathExercised,'Rapid-retreat path was not exercised: trusted +140 then+80 must both arrive before pointerup; coalesced or missing moves are not a pass');
      current.legacyVelocity=Math.abs(up.clientX-down.clientX)/current.pointerElapsedMs;current.actualReleaseDistance=before.thresholds.release;
      current.legacyFlickExercised=current.pointerElapsedMs>0&&Math.abs(up.clientX-down.clientX)<current.actualReleaseDistance&&current.legacyVelocity>=.60;
      assert.ok(current.legacyFlickExercised,`Legacy flick was not exercised: velocity${current.legacyVelocity.toFixed(3)}px/ms must reach0.60 below release${current.actualReleaseDistance.toFixed(2)}px (elapsed${current.pointerElapsedMs.toFixed(1)}ms)`);
    }
    current.after=await centered();unchanged(before,current.after,'return before release');noDispatch(current.after,'return before release');
    assert.equal(current.after.drag,false);current.passed=true;
  }finally{await cdp.detach();}
}
function naturalGestureSpecs(engine){
  return [
    {name:'mouse-edge-exit-before-first-move',kind:'mouse',desktop:true,edge:true,points:[[180,3]],expected:'like'},
    {name:'mouse-curved-return-crosses-center',kind:'mouse',points:[[30,2],[100,10],[10,26],[-110,42]],expected:'pass'},
    ...(engine==='chromium'?[
      {name:'touch-curved-return-keeps-horizontal-lock',kind:'touch',points:[[30,2],[100,10],[10,26],[-30,28],[110,24]],expected:'like'},
      {name:'touch-oblique-start-then-horizontal',kind:'touch',points:[[6,11],[18,15],[55,20],[115,25]],expected:'like'},
      {name:'touch-diagonal-control',kind:'touch',points:[[16,7],[40,16],[75,30],[115,44]],expected:'like'},
      {name:'touch-short-flick-with-one-pixel-jitter',kind:'touch',points:[[65,0],[64,1]],expected:'like',flick:true},
      {name:'touch-short-drag-pause-before-release-cancels',kind:'touch',points:[[24,0],[55,1],[54,1],[72,2]],preReleaseHoldMs:200,expected:null},
      {name:'touch-hold-listening-then-short-flick',kind:'touch',holdMs:1200,points:[[24,1],[60,3],[75,4]],expected:'like',flick:true},
      {name:'touch-horizontal-lock-final-angle-drift',kind:'touch',points:[[25,2],[65,40],[110,110]],expected:'like'},
      {name:'touch-curved-center-before-release-cancels',kind:'touch',points:[[30,2],[110,10],[0,35]],expected:null,inspectHeldCenter:true}
    ]:[])
  ];
}
async function naturalGesture(engine,index,spec){
  if(spec.desktop)await page.setViewportSize({width:1280,height:900});
  let cdp;
  try{
    const {point:initial,before}=await present(index);let point=initial;
    if(spec.edge){const box=await page.locator('#topSwipeCard').boundingBox();point={x:box.x+box.width-12,y:box.y+Math.min(150,box.height/2)};}
    cdp=spec.kind==='touch'?await context.newCDPSession(page):null;const d=driver(spec.kind,point,cdp);
    current={engine,name:spec.name,input:spec.kind==='touch'?'CDP trusted touch':'Playwright mouse',before,point,expected:spec.expected,path:spec.points,initialHoldMs:spec.holdMs||0};report.cases.push(current);
    await d.down();if(spec.holdMs)await page.waitForTimeout(spec.holdMs);
    for(const [dx,dy]of spec.points)await d.move(dx,dy,0);
    if(spec.preReleaseHoldMs)await page.waitForTimeout(spec.preReleaseHoldMs);
    if(spec.inspectHeldCenter){await settle();current.heldCenter=await sample(0,before);zeroIntent(current.heldCenter,'Curved return at center while still held');}
    await d.up();current.events=await recordEvents();current.after=await snapshot();
    unchanged(before,current.after,'Natural gesture dispatch spy');
    assert.ok(current.events.length&&current.events.every(e=>e.trusted),'Natural path must use trusted browser input');
    const down=current.events.find(e=>e.type==='pointerdown'),up=current.events.find(e=>e.type==='pointerup'&&e.pointerId===down?.pointerId);
    assert.ok(down&&up,'Natural gesture must deliver down and up, not a canceled browser path');
    current.elapsedMs=up.at-down.at;current.deliveredMoves=current.events.filter(e=>e.type==='pointermove'&&e.pointerId===down.pointerId).map(e=>({dx:e.clientX-point.x,dy:e.clientY-point.y,at:e.at}));
    let pathIndex=0;
    for(const move of current.deliveredMoves){const expected=spec.points[pathIndex];if(expected&&Math.abs(move.dx-expected[0])<=1&&Math.abs(move.dy-expected[1])<=1)pathIndex++;}
    assert.equal(pathIndex,spec.points.length,'All natural path points must actually be delivered in order; coalesced points do not exercise the regression');
    assert.equal(current.events.some(e=>e.type==='pointercancel'),false,'Intended horizontal path must not become native pointercancel');
    if(spec.flick){
      const finalDx=spec.points.at(-1)[0];assert.ok(Math.abs(finalDx)<before.thresholds.release,'Flick regression must stay below distance threshold');current.belowDistanceThreshold=true;
      const firstMove=current.deliveredMoves[0];
      const activeElapsed=spec.holdMs?up.at-firstMove.at+16:current.elapsedMs;
      current.measuredFixtureVelocity=Math.abs(finalDx)/activeElapsed;
      assert.ok(activeElapsed<=115&&current.measuredFixtureVelocity>=.60,'The trusted input must actually be a fast flick; a slow protocol-delivered path does not exercise this case');
    }
    assert.deepEqual(current.after.calls.map(c=>c.direction),spec.expected?[spec.expected]:[],'Natural gesture must dispatch only its final intended direction');
    assert.equal(current.after.drag,false,'Released natural gesture must release pointer state');
    if(!spec.expected)current.centered=await centered();
    current.passed=true;
  }finally{
    await cdp?.detach();if(spec.desktop)await page.setViewportSize(report.viewport);
  }
}
try{
  for(const engine of engines){
    browser=await pw[engine].launch();context=await browser.newContext({...pw.devices[engine==='webkit'?'iPhone 13':'Pixel 7'],viewport:report.viewport,locale:'pt-BR',reducedMotion:'no-preference',serviceWorkers:'block'});page=await context.newPage();
    page.on('pageerror',e=>report.pageErrors.push({engine,message:e.message}));page.on('response',r=>{if(new URL(r.url()).origin===origin&&new URL(r.url()).pathname==='/app.min.js')assetJobs.push(r.body().then(body=>report.appAssets.push({engine,url:r.url(),status:r.status(),sha256:sha(body),matched:sha(body)===sha(expectedApp)})));});
    await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin||u.pathname.startsWith('/api/')||route.request().resourceType()==='media')return route.abort();if(u.pathname==='/__intent_cover.svg')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#286c74"/></svg>'});if(sourceMode&&u.pathname==='/app.min.js')return route.fulfill({contentType:'text/javascript',body:expectedApp});return route.continue();});
    await page.addInitScript(()=>localStorage.setItem('sonic_search:privacy:analytics:v1','no'));
    await page.goto(origin+'/?qa=1&lang=pt&recommendation=0',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>typeof completeSwipeFeedback==='function');
    for(let n=0;n<15;n++){if(await page.locator('#appContent:not(.hidden) #topSwipeSurpriseBtn').isVisible())break;let clicked=false;for(const s of ['#privacyEssentialBtn','#languageScreen [data-lang="pt"]','#authGuestBtn','#usageGuideContinueBtn','#startBtn','#tasteCalibrationSkipBtn'])if(await page.locator(s).isVisible()){await page.locator(s).click();clicked=true;break;}if(!clicked)await page.waitForTimeout(100);}
    await page.locator('html.sonic-web-refresh').waitFor();await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>{
      window.__swipeIntent={original:completeSwipeFeedback,calls:[],events:[]};completeSwipeFeedback=(direction,element)=>{window.__swipeIntent.calls.push({direction,at:performance.now(),key:recommendationTrackKey(currentRecommendation),target:element?.id});return false;};
      for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture'])document.addEventListener(type,e=>{if(!e.target?.closest?.('#topSwipeCard')&&!swipeDragState&&!(window.__swipeIntent.observeOutsideTouch&&e.pointerType==='touch'))return;window.__swipeIntent.events.push({type,trusted:e.isTrusted,pointerType:e.pointerType,pointerId:e.pointerId,at:performance.now(),eventTimeStamp:e.timeStamp,clientX:e.clientX,clientY:e.clientY,target:e.target.tagName+'#'+e.target.id});},{capture:true,passive:true});
    });
    if(!naturalOnly){
    await reverseRelease(engine,'mouse',0);await reverseRelease(engine,'mouse',1,{long:true,hold:false});await reverseRelease(engine,'mouse',2,{reduced:true,hold:false});
    await canceled(engine,'mouse',3,'recenter');await canceled(engine,'mouse',4,'pointercancel');await canceled(engine,'mouse',5,'escape');await canceled(engine,'mouse',6,'vertical');
    if(engine==='chromium'){await reverseRelease(engine,'touch',7);await canceled(engine,'touch',8,'pointercancel');await canceled(engine,'touch',9,'vertical');await canceled(engine,'touch',10,'multitouch');await touchReturn(engine,11,true);await touchReturn(engine,12,false);await outsideScrollAndRecover(engine,13);}
    }
    for(const [index,spec]of naturalGestureSpecs(engine).entries())await naturalGesture(engine,20+index,spec);
    await page.evaluate(()=>{completeSwipeFeedback=window.__swipeIntent.original;});await context.close();context=null;await browser.close();browser=null;await save();
  }
  await Promise.all(assetJobs);assert.deepEqual(report.pageErrors,[]);assert.equal(report.cases.filter(c=>c.passed).length,report.plannedCases);assert.equal(report.appAssets.length,engines.length);assert.ok(report.appAssets.every(a=>a.status===200&&a.matched),'Executed app bytes differ from the selected source/bundle');
  report.sourceChanges=[];for(const f of files)if(sha(await fs.readFile(path.join(root,f)))!==sourceHashes[f])report.sourceChanges.push(f);assert.deepEqual(report.sourceChanges,[],'Candidate changed during the run');report.passed=true;
}catch(e){report.failure={name:e.name,message:e.message,stack:e.stack};if(current)current.failure=report.failure;await page?.screenshot({path:output.replace(/\.json$/,'')+'-first-failure.png'}).catch(()=>{});process.exitCode=1;}
finally{await context?.close();await browser?.close();await server.stop();await Promise.allSettled(assetJobs);report.finishedAt=new Date().toISOString();await save();console.log(JSON.stringify({passed:report.passed,cases:report.cases.filter(c=>c.passed).length,output,sha256:sha(await fs.readFile(output)),failure:report.failure?.message}));}
