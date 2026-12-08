// Validates exact publisher recording IDs using a bounded native-provider sample.
// Reads existing publisher observations only; never searches or refetches HTML.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'.vercel/depth-20261208/techno');
const observations=JSON.parse(await fs.readFile(path.join(out,'publisher-observations.json'),'utf8'));
const checkedAt=new Date().toISOString();
const styles=['hypnotic_techno','industrial_techno','peak_time_techno','progressive_trance'];
const source='style_depth_reviewed_20261208';
const maxBytes=196608;
const normalize=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const pending=[];
const candidates=[];
let cachedAudio=[];
if(process.argv.includes('--reuse-audio')){
 try{cachedAudio=JSON.parse(await fs.readFile(path.join(out,'native-provider-audio-observations.json'),'utf8'))}catch{}
}
function chooseObservation(o){
 if(o.style==='industrial_techno'){
  if(o.artist==='Daniel Myer')return false; // Description classifies Rendered, not this techno-electro album.
  if(o.artist==='Max und Max')return false; // Shares Max Durante with a selected solo artist.
  if(o.artist==='Crystal Geometry')return /hard hitting Techno Industrial \/ EBM music/.test(o.about);
  return o.evidenceAccepted;
 }
 if(o.style==='hypnotic_techno')return o.evidenceAccepted&&o.tracks.length<=6&&!o.tags.some(t=>['ambient','chillout','downtempo','house','breakbeat','idm'].includes(normalize(t)));
 return o.evidenceAccepted;
}
const countByArtist=new Map();
const countByStyle=new Map(styles.map(s=>[s,new Set()]));
// Prefer short stylistically focused EPs instead of albums that also contain ambient/house tracks.
const ordered=[...observations].sort((a,b)=>a.style.localeCompare(b.style)||(a.tracks.length-b.tracks.length));
for(const o of ordered){
 if(!chooseObservation(o))continue;
 for(const t of o.tracks){
  if(!t.id||!t.file?.['mp3-128']||!t.title_link?.startsWith('/track/')||t.duration<120||t.unreleased_track||t.album_preorder)continue;
  let artist=t.artist||o.artist;let title=t.title;
  if(o.evidenceKind==='publisher_editorial_compilation'&&!t.artist){const split=t.title.indexOf(' - ');if(split<1)continue;artist=t.title.slice(0,split);title=t.title.slice(split+3);}
  else if(normalize(title).startsWith(normalize(artist)+' - '))title=title.slice(artist.length+3);
  if(o.style==='industrial_techno'&&artist==='Adam X'&&title!=='On The Prowl')continue;
  // Avoid ambiguously credited remixes and collaborations; never add a remixer as a fictitious new artist.
  if(/\b(?:remix|remixed|bootleg|mashup|tribute|sample)\b/i.test(title)||/[,]| \& | and | presents /i.test(artist)||artist==='Scott Bond'){
   pending.push({style:o.style,artist,title,recordingId:'bandcamp:'+t.id,reason:'needs separate participant/version review'});continue;
  }
  const key=o.style+'|'+normalize(artist);const artists=countByStyle.get(o.style);
  if(!artists.has(normalize(artist))&&artists.size>=20)continue;
  if((countByArtist.get(key)||0)>=2)continue;
  if(candidates.some(c=>String(c.track.id)===String(t.id)))continue;
  candidates.push({style:o.style,artist,song:title,publisher:o,track:t,recordingUrl:new URL(t.title_link,o.url).href});
  artists.add(normalize(artist));countByArtist.set(key,(countByArtist.get(key)||0)+1);
 }
}
await fs.writeFile(path.join(out,'audio-candidates.json'),JSON.stringify(candidates.map(({publisher:p,track:t,...c})=>({...c,release:p.title,evidenceUrl:p.url,evidenceBasis:p.artist==='Crystal Geometry'?'publisher description names Techno Industrial / EBM for this album':p.evidenceBasis,trackId:String(t.id),durationSeconds:t.duration})),null,2));
const {chromium}=await import(process.env.SONIC_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
const passed=[];let cursor=0;let providerLimited=false;
try {
 await Promise.all(Array.from({length:2},async()=>{const page=await browser.newPage();await page.setContent('<audio id="sample" muted preload="metadata"></audio>');try {while(cursor<candidates.length){const c=candidates[cursor++];if(providerLimited){pending.push({style:c.style,artist:c.artist,song:c.song,reason:'Stopped after CDN rate limit'});continue;}
 try {
  const cached=cachedAudio.find(r=>r.recordingId==='bandcamp:'+c.track.id&&r.style===c.style&&r.artist===c.artist&&r.song===c.song&&r.recordingUrl===c.recordingUrl&&r.verification?.currentTimeAfter>=0.55&&r.verification?.httpStatus===206);
  if(cached){passed.push({...c,verification:cached.verification});console.log(JSON.stringify({style:c.style,artist:c.artist,song:c.song,reusedObservedAudio:true}));continue;}
  const response=await fetch(c.track.file['mp3-128'],{headers:{Range:`bytes=0-${maxBytes-1}`},signal:AbortSignal.timeout(15000),redirect:'error'});
  if(response.status===429)providerLimited=true;
  const range=response.headers.get('content-range')||'';const length=Number(response.headers.get('content-length'));
  if(response.status!==206||!range.startsWith(`bytes 0-${maxBytes-1}/`)||length!==maxBytes){await response.body?.cancel();throw Error('No bounded206sample: '+response.status);}
  const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length!==maxBytes)throw Error('Truncated provider sample');
  const type=response.headers.get('content-type')||'';if(!type.startsWith('audio/'))throw Error('Non-audio response');
  const audio=await page.evaluate(async ({base64,type})=>{const a=document.getElementById('sample');a.pause();a.removeAttribute('src');a.load();const b=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([b],{type}));a.src=url;a.muted=true;
   return new Promise(resolve=>{let finished=false;const done=ok=>{if(finished)return;finished=true;clearTimeout(timer);const result={ok,currentTime:a.currentTime,readyState:a.readyState,error:a.error?.code||null};a.pause();a.removeAttribute('src');a.load();URL.revokeObjectURL(url);a.ontimeupdate=a.onerror=null;resolve(result)};const timer=setTimeout(()=>done(false),9000);a.onerror=()=>done(false);a.ontimeupdate=()=>{if(a.currentTime>=0.55)done(true)};a.play().catch(()=>done(false));});
  },{base64:bytes.toString('base64'),type});
  if(!audio.ok||audio.error||audio.currentTime<0.55)throw Error('Browser playback did not advance: '+JSON.stringify(audio));
  const verification={kind:'native-provider-sample',checkedAt,httpStatus:206,contentType:type,bytes:bytes.length,contentRange:range,sha256:createHash('sha256').update(bytes).digest('hex'),browser:'chromium',currentTimeBefore:0,currentTimeAfter:audio.currentTime,readyState:audio.readyState,mediaError:audio.error,widgetTested:false};
  passed.push({...c,verification});console.log(JSON.stringify({style:c.style,artist:c.artist,song:c.song,id:c.track.id,audio:audio.currentTime}));
 }catch(error){pending.push({style:c.style,artist:c.artist,song:c.song,recordingId:'bandcamp:'+c.track.id,recordingUrl:c.recordingUrl,reason:error.message});console.log(JSON.stringify({style:c.style,artist:c.artist,pending:error.message}));}
 }}finally{await page.close()}}));
}finally{await browser.close()}
await fs.writeFile(path.join(out,'native-provider-audio-observations.json'),JSON.stringify(passed.map(c=>({style:c.style,artist:c.artist,song:c.song,recordingId:'bandcamp:'+c.track.id,recordingUrl:c.recordingUrl,verification:c.verification})),null,2));
const summary={checkedAt,source,mode:'native-provider-sample; official IDs; no complete-recording downloads; no widget verification claimed',rangeBytes:maxBytes,styles:{},pending};
for(const style of styles){
 const selected=passed.filter(c=>c.style===style).sort((a,b)=>a.artist.localeCompare(b.artist)||a.song.localeCompare(b.song));
 const records=selected.map(c=>{const id=String(c.track.id);const tags=[source,'recording_identity_verified','audio_browser_verified','publisher_recording_genre_verified','bpm_unknown','vocals_unknown'];
  const row={style,artist:c.artist,song:c.song,label:c.publisher.label,bandcamp_track_url:c.recordingUrl,bandcamp_track_id:id,cover_art_url:`https://f4.bcbits.com/img/a${c.publisher.artId}_5.jpg`,release_date:new Date(c.publisher.releaseDate).toISOString().slice(0,10),duration_sec:String(Math.round(c.track.duration)),artist_genre:style.replaceAll('_',' ')+' — publisher release evidence',confidence:'high',genre_evidence_url:c.publisher.url,source_url:c.recordingUrl,recording_id:'bandcamp:'+id,source_tags:tags.join(';'),source};
  const proof={style,artist:row.artist,song:row.song,recordingUrl:row.source_url,evidenceUrl:row.genre_evidence_url,recordingId:row.recording_id,provider:'bandcamp',evidenceLabel:c.publisher.label+' · '+style.replaceAll('_',' '),bandcampTrackId:id,requiredTags:tags.slice(0,4),checkedAt,releaseTitle:c.publisher.title,publisherTags:c.publisher.tags,evidenceKind:c.publisher.artist==='Crystal Geometry'?'publisher_release_description':c.publisher.evidenceKind,publisherTrackTitle:c.track.title,publisherArtist:c.publisher.artist,releaseTrackId:id,releaseTrackUrl:c.recordingUrl,audioVerification:c.verification};
  proof.bandcampAlbumId=c.publisher.albumId;
  proof.evidenceBasis=c.publisher.artist==='Crystal Geometry'?'publisher description names this album as Techno Industrial / EBM':c.publisher.evidenceBasis;
  if(c.artist==='Crystal Geometry')proof.classificationExcerpt='hard hitting Techno Industrial / EBM music';
  if(c.artist==='Adam X'){proof.evidenceKind='publisher_track_description';proof.classificationExcerpt='On The Prowl, moves into more industrial territory';}
  return{row,proof};
 });
 const payload={version:1,style,records,identityAliases:[],performerMemberships:[],recordingParticipants:[]};
 if(style==='hypnotic_techno'){
  if(records.some(r=>r.row.artist==='Pianeti Sintetici'))payload.performerMemberships.push({artist:'Pianeti Sintetici',member:'Davide Perrone',evidenceUrl:'https://hypnus.bandcamp.com/album/esplora-ii'});
  if(records.some(r=>r.row.artist==='Primal Code'))payload.performerMemberships.push({artist:'Primal Code',member:'Davide Perrone',evidenceUrl:'https://hypnus.bandcamp.com/album/2099-saga'},{artist:'Primal Code',member:'Gabriele Giuggioli',evidenceUrl:'https://hypnus.bandcamp.com/album/2099-saga'});
 }
 if(style==='industrial_techno'&&records.some(r=>r.row.artist==='Orphx'))payload.performerMemberships.push({artist:'Orphx',member:'Rich Oddie',evidenceUrl:'https://orphx.bandcamp.com/album/the-way-through-all-things-sg2396-back-in-stock'},{artist:'Orphx',member:'Christina Sealey',evidenceUrl:'https://orphx.bandcamp.com/album/the-way-through-all-things-sg2396-back-in-stock'});
 if(style==='progressive_trance')for(const {row}of records){
  if(row.artist==='Lustral'&&row.song==='Everytime (Nalin & Kane Extended Mix)')payload.recordingParticipants.push({artist:row.artist,song:row.song,recordingId:row.recording_id,participants:['Nalin & Kane'],evidenceUrl:row.genre_evidence_url});
 }
 const artistCount=new Set(records.map(r=>normalize(r.row.artist))).size;
 const counts=new Map();for(const r of records)counts.set(r.row.artist,(counts.get(r.row.artist)||0)+1);
 summary.styles[style]={artists:artistCount,recordings:records.length,artistsWithTwoRecordings:[...counts].filter(([,n])=>n>=2).length,artistNames:[...counts.keys()],file:`data/${style}-depth-reviewed-20261208.json`};
 if(artistCount>=10)await fs.writeFile(path.join(root,summary.styles[style].file),JSON.stringify(payload,null,2)+'\n');else await fs.writeFile(path.join(out,style+'-insufficient-pending.json'),JSON.stringify(payload,null,2));
}
await fs.writeFile(path.join(out,'audio-and-depth-report.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify({styles:summary.styles,pending:pending.length}));
if(styles.some(s=>summary.styles[s].artists<10))process.exitCode=1;
