// Headless controller test. No network, decoded media, timers, or audio.
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const P=require('../sonic-tv-program.js');
const read=f=>fs.readFileSync(f,'utf8');
const sets=vm.runInNewContext(read('sonic-tv-list.js')+';sonicTvSets');
const proof=JSON.parse(read('scripts/fixtures/sonic-tv-metadata.json'));
assert.equal(new Set(sets.map(x=>x.id)).size,sets.length);
assert.equal(P.create(sets).byId.size,sets.length);
assert.equal(Object.keys(proof).length,sets.length);
// Require a checked recording, not just a YouTube link with a genre tag.
// The original sunset mix predates the 20 min floor for added recordings.
const format=/\b(?:mix|mixtape|dj|set|live|boiler room|festival|vinyl|sessions?|b2b|mixmag|HÖR|live[ -]?set)\b/iu;
assert.equal(sets.filter(s=>proof[s.id]?.source==="tv-original").length,27);
for(const s of sets){
 assert.equal(proof[s.id].title,s.title);assert.equal(proof[s.id].channel,s.channel);
 const {source,seconds,checked}=proof[s.id];
 assert(['tv-original','app.js','youtube'].includes(source));
 assert(Number.isFinite(Date.parse(checked)));
 assert(Number.isInteger(seconds) && (seconds>=1200 ||
   (source==='tv-original' && s.id==='xBMALn5gKKA' && seconds===1159)),s.id);
 assert(P.suitableTitle(s.title));
 assert(format.test(s.title) || (s.channel==='Anjunadeep' && s.id==='sFmQ3KOqZTA'),s.title);
 assert.equal(proof[s.id].url,'https://www.youtube.com/watch?v='+s.id);
 assert(fs.existsSync('web-style-art/v1/photo/'+s.theme+'.webp'));
}
const reviewed=P.create(sets);
assert(!reviewed.byId.has('0wM1_HM7EIg'));
assert.equal(reviewed.byId.get('i-vexvhHbNw').channel,'Mixmag');
reviewed.merge([['0wM1_HM7EIg',1700000000000]]);
assert.deepEqual(reviewed.history(),[['0wM1_HM7EIg',1700000000000]]);
assert.equal(reviewed.add([{id:'0wM1_HM7EIg',channel:'noDropz.',theme:'deep_house',title:'Minimal House Mix | NoDropz Express #002'}]),0);
const date=(d,h)=>new Date(2026,11,28+d,h,30);
const at=(d,h,m=0)=>new Date(2026,11,28+d,h,m);
const expectedHours=['00:00–06:00','06:00–10:00','10:00–12:00','12:00–14:00','14:00–18:00','18:00–00:00'];
const styles=new Set();
for(let d=0;d<7;d++){
 const {bands,show}=P.guideFor(date(d,0))[d];
 assert.deepEqual(bands.map(b=>b.range),expectedHours);
 assert.deepEqual(bands.map(b=>b.name),P.periods);
 assert.deepEqual(bands.map(b=>b.genres[0]),P.week[d]);
 assert.equal(show.name,'Sonic Search recomenda');assert.equal(show.range,'20:00–22:00');
 assert.equal(new Set(show.genres).size,3);
 for(const genre of show.genres){styles.add(genre);assert(sets.some(set=>set.theme===genre));}
 for(let m=0;m<1440;m++){
  const slot=P.slot(at(d,0,m)), special=m>=1200&&m<1320;
  const i=[360,600,720,840,1080,1440].findIndex(end=>m<end);
  assert.equal(slot.day,d);assert.equal(slot.period,i);assert.equal(slot.featured,special);
  assert.equal(slot.entry,special?show:bands[i]);
 }
 assert.equal(new Set([19,20,22].map(h=>P.slot(at(d,h)).key)).size,3);
 const deck=P.create(sets);
 const opening=deck.plan(at(d,20));
 assert.deepEqual(opening.map(x=>x.theme),show.genres);
 assert.deepEqual(deck.plan(at(d,21,59)),opening);
 const depleted=P.create(sets);
 const played=sets.filter(x=>show.genres.includes(x.theme));
 depleted.merge(played.map(x=>[x.id,+at(d,17)]));
 const remaining=depleted.plan(at(d,20));
 assert.equal(remaining.length,3);assert(remaining.every(x=>!depleted.log.has(x.id)));
}
assert.deepEqual(styles,new Set(sets.map(x=>x.theme)));
const lunchCount=sets.filter(x=>P.slot(date(0,13)).group.includes(x.theme)).length;
// All ten styles change time slots, even at DST and year boundaries.
function pattern(guide,genre){
 return [...new Set(guide.flatMap(day=>day.bands.filter(b=>b.genres.includes(genre)).map(b=>b.start)))].sort();
}
for(let w=-54;w<54;w++){
 const previous=P.guideFor(at(w*7-1,23,59)),current=P.guideFor(at(w*7,0));
 for(const style of styles)assert.notDeepEqual(pattern(previous,style),pattern(current,style),style);
 for(const [d,{bands,show}] of current.entries()){
   assert.deepEqual(bands.map(b=>b.range),expectedHours);
   assert.equal(show.range,'20:00–22:00');
   assert.equal(show.genres[0],bands[5].genres[0]);assert.equal(new Set(show.genres).size,3);
   assert(['ambient','downtempo','organic_house','chillout'].includes(bands[3].genres[0]));
   assert.equal(P.slot(at(w*7+d,20)).entry,show);
   assert.equal(P.slot(at(w*7+d,22)).entry,bands[5]);
   assert.equal(P.guideFor(at(w*7+d,23,59)),current);
 }
}
assert.deepEqual(P.guideFor(at(0,0)),P.guideFor(at(12*7,0)));
const hours=[2,8,11,13,16,21];
const times=[],transitions=[],opens=[];
const bench=(arr,f)=>{const a=performance.now();const x=f();arr.push(performance.now()-a);return x;};
for(let d=0;d<7;d++){
 for(const [i,h] of hours.entries()){
  const t=date(d,h), band=P.slot(t);
  assert.equal(band.day,d);assert.equal(band.period,i);
  if(i===3)assert(['ambient','downtempo','organic_house','chillout'].includes(band.theme));
  const deck=P.create(sets),played=new Set();
  for(let j=0;j<sets.length;j++){
   let queue=bench(times,()=>deck.plan(t));
   if (!queue.length && deck.outside) {
     assert.equal(i,3);assert.equal(j,lunchCount);deck.expand();queue=deck.plan(t);
   }
   const [first]=queue;
   if(i===3 && j<lunchCount) assert(band.group.includes(first.theme));
   if(!j)assert.equal(first.theme,P.week[d][i]);
   assert.equal(queue.length,Math.min(3,sets.length-j-deck.outside));
   assert.equal(new Set(queue.map(s=>s.id)).size,queue.length);
   assert(!played.has(first.id));played.add(first.id);
   deck.advance(first.id,'playing',+t);
   if(queue[1])assert.equal(deck.plan(t)[0].id,queue[1].id);
  }
  assert.equal(deck.plan(t).length,0);
  const fresh=P.create(sets);fresh.merge([...deck.log]);assert.equal(fresh.plan(date(d+7,h)).length,0);
 }
}
assert.equal(P.slot(date(0,8)).theme,'ambient');assert.equal(P.slot(date(0,11)).theme,'organic_house');
assert.equal(P.slot(date(3,21)).theme,'techno');assert.equal(P.slot(date(4,21)).theme,'psytrance');
assert.equal(P.slot(date(6,21)).theme,'psycore');
const hist=new Map([['a',+date(0,12)],['b',+date(6,10)],['c',+date(-1,18)]]);
assert.deepEqual(P.recent(hist,date(6,11),true).map(x=>x[0]),['b','a']);
assert.deepEqual(P.recent(hist,date(6,11),false).map(x=>x[0]),['b']);
assert.equal(P.recent(hist,date(7,1),true).length,0);
class Node{
 constructor(){this.style={};this.children=[];this.parentElement={};this.classList={contains:()=>true};}
 setAttribute(k,v){this[k]=v;}
 append(...c){this.children.push(...c);}
 replaceChildren(...c){this.children=c;}
}
const html=read('index.html');
function session(store=new Map(),offline=false,simulate=false){
 const nodes={},events={},players=[];
 for(const [,id] of html.matchAll(/id="(tv\w+|sonicTvPanel)"/g))nodes[id]=new Node();
 nodes.tvRanges.append(new Node(),new Node());
 const on=(key,fn)=>events[key]=fn;
 let cur=date(0,8), attempts=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[+cur]))}static now(){return +cur;}}
 class Player{
  constructor(el,opts){this.handlers=opts.events;this.id=opts.videoId;players.push(this);this.calls=[];}
  loadVideoById(id){this.id=id;this.calls.push(id);}
  getVideoData(){return {video_id:this.id};}
  playVideo(){this.played=true;} mute(){this.muted=true;} unMute(){this.muted=false;}
  setVolume(v){this.volume=v;}destroy(){this.destroyed=true;}
  event(name,data){this.handlers[name]({target:this,data});}
  state(x){this.event('onStateChange',x);}
 }
 const ctx={queueMicrotask,URLSearchParams,AbortSignal,window:{addEventListener:on,sonicOfflineLink:simulate?{}:offline},document:{getElementById:k=>nodes[k],createElement:()=>new Node(),addEventListener:on},
   location:{origin:'http://127.0.0.1:4482'},storageKeyForSession:()=> 'user',Date:Clock,
   localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
   loadDjYoutubeIframeApi:async()=>{attempts++;return {Player}},audioEnabled:false,audioVolume:.8,audioUnavailable:false,
   setTimeout:(f,ms)=>{if(ms===12000) events.timer=f;else if(ms===60000) events.tick=f;},clearTimeout:()=>{}};
 if (simulate) {
  ctx.location.search="?tvDemo=1";
  vm.runInNewContext(read("scripts/tv-demonstration.js"),ctx);
 }
 vm.runInNewContext(['sonic-tv-list','sonic-tv-program','sonic-tv'].map(f=>read(f+'.js')).join('\n'),ctx);
 const ctrl=ctx.window.SonicTV;
 return {nodes,ctrl,events,players,ctx,store,time:d=>{cur=d;events.tick()},attempts:()=>attempts,
   open:()=>bench(opens,()=>ctrl.setActive(true)),close:()=>ctrl.setActive(false), history:()=>JSON.parse(store.get('user')||'[]')};
}
(async()=>{
 // A real feed record, isolated from any network. The rolling source may
 // lose or relist a set months after playback, even with a different ID.
 const remote={id:"sm07mMZ2dSs",theme:"ambient",title:"Anjunachill The Yearbook 2026 (Continuous Mix)",channel:"Anjunachill"};
 const extra={id:"U2FlWqycvSM",theme:"ambient",title:"Anjunachill On Air 18: Above & Beyond | Hosted by Penelope",channel:"Anjunachill"};
 const full=()=>new Map([["user",JSON.stringify(sets.map(x=>[x.id,+date(-365,10)]))]]);
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const incoming=session(full());
 const requests=[];
 incoming.ctx.fetch=async (url,options)=>{
   requests.push([url,options.credentials]);
   if(requests.length===1)throw Error("offline");
   return {ok:true,json:async()=>({sets:[remote,remote,sets[0],{...extra,theme:"unknown"},null]})};
 };
 incoming.open();await flush();
 assert.equal(incoming.nodes.tvCount.textContent,"0 na seleção");
 incoming.time(at(0,8,44));await flush();assert.equal(requests.length,1);
 incoming.time(at(0,8,45));await flush();assert.equal(requests.length,2);
 assert.deepEqual(requests[1],["/api/music?route=tv-sets","omit"]);
 assert.equal(incoming.nodes.tvName.textContent,remote.title);assert.equal(incoming.players.length,0);
 await incoming.nodes.tvCover.onclick();
 const r=incoming.players[0];r.event("onReady");r.state(1);
 incoming.time(at(0,14,44));await flush();assert.equal(requests.length,2);
 incoming.time(at(0,14,45));await flush();assert.equal(requests.length,3);
 assert.equal(r.id,remote.id);assert.equal(r.calls.length,0);
 r.state(0);assert.equal(incoming.nodes.tvCount.textContent,"0 na seleção");
 assert.equal(incoming.history().length,sets.length+1);incoming.close();
 const gone=session(incoming.store);gone.open();
 gone.nodes.tvPast.open=true;gone.nodes.tvPast.ontoggle();gone.nodes.tvRanges.children[1].onclick();
 gone.time(at(0,10));gone.nodes.tvPast.ontoggle();
 assert.equal(gone.nodes.tvHistory.children[0].children[1].textContent,remote.title);
 assert.equal(gone.nodes.tvCount.textContent,"0 na seleção");gone.close();
 const relisted=session(incoming.store);
 relisted.open();relisted.ctx.fetch=async()=>({ok:true,json:async()=>({sets:[remote,{...extra,title:remote.title.toUpperCase()}]})});
 relisted.time(at(366,10));await flush();
 assert.equal(relisted.nodes.tvCount.textContent,"0 na seleção");
 assert.equal(relisted.history().length,sets.length+1);
 assert.equal(relisted.nodes.tvPastCount.textContent,'0 hoje');relisted.close();
 const pendingFeed=session();let send;
 pendingFeed.ctx.fetch=()=>new Promise(resolve=>{send=resolve;});
 pendingFeed.open();const initialName=pendingFeed.nodes.tvName.textContent;
 const initialNext=pendingFeed.nodes.tvQueue.children[0];
 await pendingFeed.nodes.tvCover.onclick();const underway=pendingFeed.players[0];
 underway.event('onReady');underway.state(1);
 send({ok:true,json:async()=>({sets:[remote,extra]})});await flush();
 assert.equal(pendingFeed.nodes.tvName.textContent,initialName);
 assert.equal(pendingFeed.nodes.tvQueue.children[0],initialNext);
 assert.equal(pendingFeed.nodes.tvCount.textContent,(sets.length+1)+" na seleção");
 pendingFeed.time(at(6,23,59));pendingFeed.time(at(7,0));
 assert.equal(underway.calls.length,0);assert.equal(pendingFeed.history().length,1);
 assert.equal(pendingFeed.nodes.tvPeriod.textContent,"Segunda · Madrugada · 00:00–06:00");
 underway.state(0);assert.equal(underway.calls.length,1);assert.equal(pendingFeed.nodes.tvTheme.textContent,"Chillout");
 underway.state(1);assert.equal(pendingFeed.history().length,2);
 pendingFeed.close();
 const longRun=P.create(sets);
 for(let i=0;i<sets.length;i++){
   const t=at(i,20), set=longRun.plan(t)[0];
   assert(!longRun.log.has(set.id));longRun.advance(set.id,"playing",+t);
 }
 assert.deepEqual(longRun.plan(at(730,21)),[]);
 const lastLight=session(new Map([["user",JSON.stringify(sets.filter(x=>P.slot(at(0,13)).group.includes(x.theme)).slice(1).map(x=>[x.id,+date(-15,12)]))]]));
 lastLight.open();lastLight.time(at(0,13));await lastLight.nodes.tvCover.onclick();
 const endLunch=lastLight.players[0];endLunch.event('onReady');endLunch.state(1);endLunch.state(0);
 assert.equal(endLunch.calls.length,1);assert(!lastLight.history().some(([id])=>id===endLunch.id));lastLight.close();
 const off=session(new Map(),true);off.open();await off.nodes.tvCover.onclick();assert.equal(off.attempts(),0);assert(off.nodes.tvLink.hidden);
 const demo=session(new Map(),true,true);
 demo.open();await demo.nodes.tvCover.onclick();await Promise.resolve();await Promise.resolve();
 const button=demo.nodes.tvFrame.children[0].children[1];
 for(let i=0;i<4;i++){button.onclick();await Promise.resolve();}
 assert.equal(demo.history().length,0);
 assert.equal(JSON.parse(demo.store.get('sonic_tv_mock_v1')).length,5);
 assert.equal(demo.attempts(),0);demo.close();
 const s=session();s.open();
 const n=s.nodes;
 assert.equal(s.attempts(),0);assert.equal(n.tvQueue.children.length,2);
 const first=n.tvName.textContent;n.tvNext.onclick();assert.notEqual(first,n.tvName.textContent);
 assert.equal(s.history().length,0);n.tvSchedule.open=true;n.tvSchedule.ontoggle();n.tvDays.children[6].onclick();
 assert.equal(n.tvBands.children[5].children[1].children[1].textContent,'Psycore');
 assert.equal(n.tvBands.children[6].children[1].children[0].textContent,'Sonic Search recomenda');
 assert(!n.tvBands.children.some(row=>row['aria-current']));
 const pending=n.tvCover.onclick();s.close();await pending;assert.equal(s.players.length,0);
 s.open();await n.tvCover.onclick();const p=s.players[0];p.event("onReady");assert(p.muted);
 const planned=n.tvQueue.children[0];
 p.event('onAutoplayBlocked');assert(!n.tvResume.hidden);assert.equal(s.history().length,0);
 await n.tvResume.onclick();assert(p.played);p.state(1);p.state(1);
 assert.equal(n.tvQueue.children[0],planned);assert.equal(s.history().length,1);s.ctx.audioEnabled=true;s.ctrl.syncSound();assert(!p.muted);assert.equal(p.volume,80);
 const old=p.id;s.time(date(4,21));assert.equal(p.id,old);
 p.state(0);assert.equal(p.calls.length,1);assert.equal(n.tvTheme.textContent,'Psytrance');
 const fresh=p.id;p.id=old;p.state(1);p.state(0);p.event('onError',100);p.id=fresh;
 assert.equal(p.calls.length,1);p.state(0);assert.equal(p.calls.length,1);
 p.state(1);n.tvPast.open=true;n.tvPast.ontoggle();assert.equal(n.tvHistory.children.length,1);
 n.tvRanges.children[1].onclick();assert.equal(n.tvHistory.children.length,2);
 n.tvNext.onclick();p.state(1);s.close();assert(p.destroyed);
 p.state(0);assert.equal(s.history().length,3);
 const s2=session(s.store);s2.open();await s2.nodes.tvCover.onclick();
 assert(!s.history().some(([id])=>id===s2.players[0].id));
 const skip=session();skip.open();
 const offered=new Set();
 for(let j=0;j<sets.length;j++){assert(!offered.has(skip.nodes.tvName.textContent));offered.add(skip.nodes.tvName.textContent);skip.nodes.tvNext.onclick();}
 assert.equal(skip.nodes.tvResume.textContent,'Ver os pulados');assert.equal(skip.history().length,0);
 const lunch=session();lunch.open();lunch.time(date(0,13));
 for(let i=0;i<lunchCount;i++)lunch.nodes.tvNext.onclick();
 assert.equal(lunch.nodes.tvResume.textContent,'Explorar outros estilos');
 await lunch.nodes.tvResume.onclick();assert.equal(lunch.players.length,1);
 // Errors never consume the queue, even if the failed iframe repeats events.
 for (const code of [2,5,100,101,150,153]) {
  const err=session();err.open();await err.nodes.tvCover.onclick();
  const bad=err.players[0], title=err.nodes.tvName.textContent, queue=err.nodes.tvQueue.children[0];
  bad.event("onReady");bad.event("onError",code);
  assert(bad.destroyed);assert.equal(bad.calls.length,0);assert.equal(err.history().length,0);
  assert.equal(err.nodes.tvName.textContent,title);assert.equal(err.nodes.tvQueue.children[0],queue);
  assert(err.nodes.tvStatus.textContent.includes(String(code)));assert.equal(err.nodes.tvResume.textContent,"Tentar novamente");
  bad.event("onError",150);bad.state(1);bad.state(0);
  assert.equal(err.nodes.tvName.textContent,title);assert.equal(err.history().length,0);
  await err.nodes.tvResume.onclick();const retry=err.players[1];assert.equal(retry.id,bad.id);
  retry.event("onReady");retry.event("onError",code);
  assert.equal(err.nodes.tvName.textContent,title);assert.equal(err.history().length,0);
  await err.nodes.tvNext.onclick();const next=err.players[2];assert.notEqual(next.id,retry.id);
  next.event("onReady");next.state(0);assert.equal(next.calls.length,0);
  next.state(1);next.state(0);assert.equal(next.calls.length,1);assert.equal(err.history().length,1);
  err.close();
 }
 const timeout=session();timeout.open();await timeout.nodes.tvCover.onclick();timeout.events.timer();
 assert(timeout.players[0].destroyed);assert(!timeout.nodes.tvResume.hidden);
 const stalled=session();stalled.open();await stalled.nodes.tvCover.onclick();
 const stuck=stalled.players[0];stuck.event("onReady");stalled.events.timer();
 assert(!stalled.nodes.tvReload.hidden);await stalled.nodes.tvReload.onclick();
 assert(stuck.destroyed);stuck.state(1);assert.equal(stalled.history().length,0);
 const rebuilt=stalled.players[1];assert.equal(rebuilt.id,stuck.id);
 rebuilt.event("onReady");rebuilt.state(1);assert.equal(stalled.history().length,1);stalled.close();
 const early=session();early.open();await early.nodes.tvCover.onclick();
 const loading=early.players[0];await early.nodes.tvNext.onclick();
 assert(loading.destroyed);assert.equal(early.players.length,2);
 loading.event("onReady");loading.state(1);assert.equal(early.history().length,0);
 const latest=early.players[1];latest.event("onReady");latest.state(1);
 assert(latest.played);assert.notEqual(latest.id,loading.id);
 assert.deepEqual(early.history().map(([id])=>id),[latest.id]);early.close();
 const locked=session();locked.ctx.localStorage.getItem=()=>{throw Error("private")};locked.open();assert(locked.nodes.tvStorage.textContent.length);
 // The local clock updates the guide and upcoming choices, never the running player.
 const prime=session();prime.open();prime.time(at(3,19,59));
 const ui=prime.nodes;ui.tvSchedule.open=true;ui.tvSchedule.ontoggle();
 assert.equal(ui.tvBands.children[5]['aria-current'],'time');
 await ui.tvCover.onclick();const playing=prime.players[0];playing.event('onReady');playing.state(1);
 const id=playing.id;
 prime.time(at(3,20));
 assert.equal(playing.id,id);assert.equal(playing.calls.length,0);assert.equal(prime.history().length,1);
 assert.equal(ui.tvBands.children[6]['aria-current'],'time');
 assert.equal(ui.tvPeriod.textContent,'Quinta · Sonic Search recomenda · 20:00–22:00');
 assert.equal(ui.tvQueue.children[0].children[0].textContent,'01  /  Deep & tech house');
 const predicted=ui.tvQueue.children[0].children[1].textContent;
 prime.time(at(3,21,59));playing.state(0);assert.equal(ui.tvName.textContent,predicted);
 assert.equal(playing.calls.length,1);playing.state(1);assert.equal(prime.history().length,2);
 prime.time(at(3,22));assert.equal(ui.tvBands.children[5]['aria-current'],'time');
 assert.equal(playing.calls.length,1);assert.equal(ui.tvName.textContent,predicted);
 assert.equal(ui.tvPeriod.textContent,'Quinta · Noite · 18:00–00:00');
 prime.time(at(4,0));assert.equal(ui.tvBands.children[0]['aria-current'],'time');
 assert.equal(ui.tvPeriod.textContent,'Sexta · Madrugada · 00:00–06:00');
 assert.equal(playing.calls.length,1);assert.equal(prime.history().length,2);prime.close();
 for(let j=0;j<8;j++){
  const f=session();f.open();
  for(let i=0;i<8;i++){f.close();f.open();}
  await f.nodes.tvCover.onclick();
  const player=f.players[0];player.event('onReady');
  const seen=new Set();
  for(let i=0;i<sets.length;i++){
   assert(!seen.has(player.id));seen.add(player.id);player.state(1);
   const next=f.nodes.tvQueue.children[0].children[1]?.textContent;
   if(i===sets.length-1){ player.state(0);break; }
   bench(transitions,()=>player.state(0));assert.equal(f.nodes.tvName.textContent,next);
  }
  assert(player.destroyed);assert.equal(f.players.length,1);
  assert.equal(f.history().length,sets.length);
  assert.match(f.nodes.tvName.textContent,/Todos os sets/);
  assert(f.nodes.tvNext.hidden);
 }
 function stats(arr){arr.sort((a,b)=>a-b);return {n:arr.length,median:arr[Math.floor(arr.length/2)],p95:arr[Math.floor(.95*arr.length)],max:arr.at(-1)};}
 const result={unit:'ms',environment:'Node, mock DOM, memory store and mock YouTube, synchronous calls only',sets:sets.length,periods:42,minutesChecked:7*1440,weeks:108,editions:P.guideFor(date(0,0)).length,genres:styles.size,plan:stats(times),activate:stats(opens),ended:stats(transitions)};
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
