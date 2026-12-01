// Explicit, read-only catalog verification. Never imports environment credentials.
// Publishes only rows whose provider identity and browser audio have been verified.
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const {chromium}=await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const checkedAt=new Date().toISOString();
const sources={
 punk:'https://music.apple.com/us/playlist/punk-deep-cuts/pl.5f1a74f29d4a406e854f2544319b58aa',
 new_wave:'https://music.apple.com/us/playlist/beyond-the-hits-new-wave/pl.01ccb3295d1748e8a23d54273fc17981',
 darkwave:'https://music.apple.com/us/playlist/dark-wave-essentials/pl.408aa52e952943dd8ba9de91ae80d636'
};
const get=url=>execFileSync('curl',['-L','--fail','-sS','--max-time','30',url],{encoding:'utf8',maxBuffer:12000000});
const norm=s=>String(s).normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
const older=JSON.parse(await fs.readFile(path.join(root,'data/rock-preview-v1.json'),'utf8'));
const candidates=[];
for(const track of older.tracks.filter(t=>['alternative_rock','indie_rock','psychedelic'].includes(t.genre))) candidates.push({style:'rock',id:track.key.split(':')[1],country:'br',name:track.song,artist:track.artist,evidence:track.evidence.sourceUrl,classification:'Existing Sonic rock editorial selection, revalidated against provider identity',editorialOrigin:'data/rock-preview-v1.json'});
for(const [style,url]of Object.entries(sources)) {
 const html=get(url);const schemas=[...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
 const playlist=schemas.find(s=>Array.isArray(s.track));if(!playlist)throw new Error('Missing provider playlist '+style);
 // Bounded starter catalog; every row has track-level editorial membership.
 for(const track of playlist.track.slice(0,style==='new_wave'?18:24)) {
  const id=new URL(track.url).pathname.split('/').at(-1);if(!/^\d+$/.test(id))continue;
  candidates.push({style,id,country:'us',name:track.name,evidence:url,classification:'Exact recording selected by Apple Music in '+(style==='punk'?'Punk Deep Cuts':style==='new_wave'?'Beyond the Hits: New Wave':'Dark Wave Essentials')});
 }
 console.log('Collected provider playlist',style,playlist.track.length);
}
const metadata=new Map();
for(const country of ['br','us']) {
 const ids=[...new Set(candidates.filter(x=>x.country===country).map(x=>x.id))];
 const result=JSON.parse(get('https://itunes.apple.com/lookup?country='+country+'&id='+ids.join(',')));
 for(const row of result.results || [])if(row.kind==='song')metadata.set(country+':'+row.trackId,row);
}
const accepted=[],excluded=[];
for(const candidate of candidates) {
 const track=metadata.get(candidate.country+':'+candidate.id);
 if(!track || norm(track.trackName)!==norm(candidate.name) || (candidate.artist && norm(track.artistName)!==norm(candidate.artist)) || !track.previewUrl?.startsWith('https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview')) {excluded.push({...candidate,reason:'provider identity/preview missing or changed',returned:track?.trackName});continue;}
 const recording=new URL(track.trackViewUrl);recording.searchParams.delete('uo');recording.searchParams.delete('at');
 accepted.push({...candidate,track,recordingUrl:recording.href});
}
const browser=await chromium.launch({headless:true,executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--autoplay-policy=no-user-gesture-required']});
let index=0;const playable=[];
try {
 await Promise.all(Array.from({length:3},async()=>{
  const page=await browser.newPage();await page.setContent('<audio id="sample"></audio>');
  while(index<accepted.length) {
   const candidate=accepted[index++];
   const audio=await page.evaluate(async url=>{
    const a=document.getElementById('sample');a.pause();a.removeAttribute('src');a.load();a.src=url;
    return await new Promise(resolve=>{let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);a.pause();a.oncanplay=a.onerror=a.ontimeupdate=null;resolve({ok,duration:a.duration,readyState:a.readyState,currentTime:a.currentTime,error:a.error?.code || null});};const timer=setTimeout(()=>finish(false),12000);a.onerror=()=>finish(false);a.oncanplay=()=>a.play().catch(()=>finish(false));a.ontimeupdate=()=>{if(a.currentTime>.2)finish(true);};a.load();});
   },candidate.track.previewUrl);
   if(audio.ok){playable.push({...candidate,audio});console.log('Verified',candidate.style,candidate.track.artistName,'—',candidate.track.trackName);}else excluded.push({...candidate,track:undefined,reason:'browser audio unavailable',audio});
  }
  await page.close();
 }));
} finally {await browser.close();}
const rows=[],summary={checkedAt,sources,styles:{},excluded};
for(const style of ['rock','punk','new_wave','darkwave']) {
 const selected=playable.filter(x=>x.style===style).sort((a,b)=>a.track.artistName.localeCompare(b.track.artistName)||a.track.trackName.localeCompare(b.track.trackName));
 if(selected.length<8 || new Set(selected.map(x=>x.track.artistName)).size<4)throw new Error('Insufficient verified coverage for '+style);
 const records=selected.map(item=>{
  const {track}=item, id=String(track.trackId),tags='web_rock_wave_v1;recording_identity_verified;audio_browser_verified;bpm_unknown;vocals_unknown';
  const row={universe:style==='darkwave'?'electronic':'rock_metal',style,artist:track.artistName,song:track.trackName,preview_url:track.previewUrl,cover_art_url:track.artworkUrl100,release_date:track.releaseDate?.slice(0,10)||'',duration_sec:String(Math.round(track.trackTimeMillis/1000)),artist_genre:style,confidence:'high',genre_evidence_url:item.evidence,source_url:item.recordingUrl,recording_id:'apple_music:'+id,source_tags:tags,source:'web_rock_wave_v1_20261201'};
  const proof={style,artist:row.artist,song:row.song,recordingUrl:row.source_url,evidenceUrl:row.genre_evidence_url,recordingId:row.recording_id,provider:'apple_music',evidenceLabel:item.classification,previewUrl:row.preview_url,itunesCountry:item.country,appleTrackId:id,requiredTags:['web_rock_wave_v1','recording_identity_verified','audio_browser_verified'],checkedAt};
  rows.push(row);return {row,proof};
 });
 const payload={version:1,style,checkedAt,records,identityAliases:[],performerMemberships:[],recordingParticipants:[]};
 await fs.writeFile(path.join(root,'data',style.replaceAll('_','-')+'-web-reviewed-recordings.json'),JSON.stringify(payload,null,2)+'\n');
 summary.styles[style]={count:records.length,artists:new Set(records.map(r=>r.row.artist)).size,recordings:selected.map(i=>({artist:i.track.artistName,title:i.track.trackName,id:i.id,recordingUrl:i.recordingUrl,previewUrl:i.track.previewUrl,audio:i.audio,evidence:i.evidence,classification:i.classification,editorialOrigin:i.editorialOrigin}))};
}
await fs.writeFile(path.join(root,'data/web-rock-wave-recordings-v1.json'),JSON.stringify(rows,null,2)+'\n');
await fs.writeFile(path.join(root,'reports/web-rock-wave-provider-verification-20261201.json'),JSON.stringify(summary,null,2)+'\n');
console.log('Saved verified catalog',Object.fromEntries(Object.entries(summary.styles).map(([k,v])=>[k,v.count])));
