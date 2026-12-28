// Headless controller test. No network, decoded media, timers, or audio.
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const P=require('../sonic-tv-program.js');
const read=f=>fs.readFileSync(f,'utf8');
const sets=vm.runInNewContext(read('sonic-tv-list.js')+';sonicTvSets');
const proof=JSON.parse(read('scripts/fixtures/sonic-tv-metadata.json'));
assert.equal(new Set(sets.map(x=>x.id)).size,sets.length);
for(const s of sets){
 assert.equal(proof[s.id].title,s.title);assert.equal(proof[s.id].channel,s.channel);
 assert.equal(proof[s.id].url,'https://www.youtube.com/watch?v='+s.id);
 assert(fs.existsSync('web-style-art/v1/photo/'+s.theme+'.webp'));
}
const date=(d,h)=>new Date(2026,11,28+d,h,30);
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
     assert.equal(i,3);assert.equal(j,8);deck.expand();queue=deck.plan(t);
   }
   const [first]=queue;
   if(i===3 && j<8) assert(band.group.includes(first.theme));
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
 const ctx={queueMicrotask,URLSearchParams,window:{addEventListener:on,sonicOfflineLink:simulate?{}:offline},document:{getElementById:k=>nodes[k],createElement:()=>new Node(),addEventListener:on},
   location:{origin:'http://127.0.0.1:4482'},storageKeyForSession:()=> 'user',Date:Clock,
   localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
   loadDjYoutubeIframeApi:async()=>{attempts++;return {Player}},audioEnabled:false,audioVolume:.8,audioUnavailable:false,
   setTimeout:f=>{events.timer=f;},clearTimeout:()=>{},setInterval:f=>{events.tick=f;},clearInterval:()=>{}};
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
 assert.equal(n.tvBands.children.at(-1).children.at(-1).textContent,'Psycore');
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
 for(let i=0;i<8;i++)lunch.nodes.tvNext.onclick();
 assert.equal(lunch.nodes.tvResume.textContent,'Explorar outros estilos');
 await lunch.nodes.tvResume.onclick();assert.equal(lunch.players.length,1);
 const err=session();err.open();await err.nodes.tvCover.onclick();
 const bad=err.players[0];bad.event("onReady");bad.event("onError",100);assert.equal(bad.calls.length,1);
 bad.event("onError",150);assert(bad.destroyed);assert.equal(err.history().length,0);
 const timeout=session();timeout.open();await timeout.nodes.tvCover.onclick();timeout.events.timer();
 assert(timeout.players[0].destroyed);assert(!timeout.nodes.tvResume.hidden);
 const locked=session();locked.ctx.localStorage.getItem=()=>{throw Error("private")};locked.open();assert(locked.nodes.tvStorage.textContent.length);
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
 const result={unit:'ms',environment:'Node, mock DOM, memory store and mock YouTube, synchronous calls only',sets:sets.length,periods:42,plan:stats(times),activate:stats(opens),ended:stats(transitions)};
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
