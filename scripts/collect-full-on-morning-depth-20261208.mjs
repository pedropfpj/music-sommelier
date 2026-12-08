// Cached label classification + an independent authorized distributor's exact IDs.
// Only approved partial provider samples become published rows. No search or account.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'.vercel/depth-20261208/morning');
await fs.mkdir(out,{recursive:true});
const style='full_on_morning', source='style_depth_reviewed_20261208', maxBytes=196608;
const checkedAt=new Date().toISOString();
const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const decode=s=>s.replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#(?:0*39|x27);/gi,"'").replace(/&#8211;|&ndash;/g,'–').replace(/&nbsp;/g,' ');
const official=[
 [['Rumble Pack','Solitaire'],['Lamat','Fade to Gray'],['Life Extension','Relax'],['FFT','Virtual DNA'],['Shagma','Nevralgic'],['Ion','G8'],['Ital','Going to the Matrix']],
 [['Shagma','Spring Break',145],['ITP','Thought',146],['Life Extension','Lose Myself',145],['Lamat','IM Factor',148],['Huicholity','Violet Fluid',145],['Rumble Pack','Consuming Life',142],['Galactika','Open Range',143],['Psypsiq Jicuri','Luz In The Dark',148]],
 [['Ephedrix','Divine Instinct',145],['Audiotec','Black Out',145],['Perlook','Programming',146],['Re:actor','Not Madness',145],['Bohemica','Our Trajectory',145],['Life Extension','Equal In Life',145],['Ancient Beach','Astronomical Telescope',142],['Re:actor','Equations',144]]
];
const candidates=[],pending=[];
for(const volume of [1,2,3]){
 const slug=volume===1?'psychofluid-v-a-morphonic-records':`psychofluid-${volume}-compiled-by-dj-toltek-v-a-morphonic-records`;
 const metadataUrl=`https://beatspace-morphonic.bandcamp.com/album/${slug}`;
 const evidenceUrl=`https://www.morphonic-records.com/releases/va-psychofluid${volume===1?'':volume}/`;
 const publisherFile=volume===1?path.join(root,'.vercel/depth-20261208/psy/morphonic-psychofluid.html'):path.join(out,`morphonic-psychofluid${volume}.html`);
 const issuing=await fs.readFile(publisherFile,'utf8');
 assert.match(issuing,/noisa_releases_genres-fullon-morning|Morning Full-On style/);
 const lines=decode(issuing.replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]+>/g,'')).split('\n').map(s=>s.trim()).filter(Boolean);
 const album=JSON.parse(await fs.readFile(path.join(out,`psychofluid${volume}-tralbum.json`),'utf8'));
 for(const [artist,song,bpm]of official[volume-1]){
  const expected=normalize(artist+' '+song);
  const track=album.trackinfo.find(t=>normalize(t.title)===expected);
  assert.ok(track?.file?.['mp3-128']&&track.title_link?.startsWith('/track/'),`Exact distributor recording missing: ${artist} ${song}`);
  const line=lines.find(line=>normalize(line).includes(expected)&&(!bpm||line.includes(bpm+' BPM')));
  assert.ok(line,`Exact label tracklist/version/BPM not found: ${artist} ${song}`);
  const url=new URL(track.title_link,metadataUrl).href;
  const tags=[source,'recording_identity_verified','publisher_recording_genre_verified',bpm?'bpm_verified':'bpm_unknown','vocals_unknown'];
  const row={style,artist,song,label:'Morphonic Records',...(bpm?{bpm:String(bpm)}:{}),bandcamp_track_id:String(track.id),bandcamp_track_url:url,recording_id:'bandcamp:'+track.id,source_url:url,genre_evidence_url:evidenceUrl,cover_art_url:`https://f4.bcbits.com/img/a${album.art_id}_5.jpg`,release_date:new Date(album.current.release_date).toISOString().slice(0,10),duration_sec:String(Math.round(track.duration)),artist_genre:'Full-On Morning — issuing label release category and exact track list',confidence:'high',source,source_tags:tags.join(';')};
  const proof={style,artist,song,recordingId:row.recording_id,provider:'bandcamp',bandcampTrackId:String(track.id),bandcampAlbumId:String(album.current.id),recordingUrl:url,evidenceUrl,metadataUrl,evidenceLabel:'Morphonic Records · FULLON MORNING',evidenceKind:'issuing_label_release_category_and_tracklist',publisherTrackTitle:track.title,releaseTitle:album.current.title,requiredTags:[source,'recording_identity_verified','publisher_recording_genre_verified','audio_browser_verified'],...(bpm?{bpmExact:bpm,bpmEvidenceUrl:evidenceUrl,bpmEvidenceKind:'publisher_tracklist_exact',bpmMetadataOnly:true}:{}),checkedAt};
  candidates.push({row,proof,stream:track.file['mp3-128']});
 }
}
await fs.writeFile(path.join(out,'candidates.json'),JSON.stringify(candidates,null,2));
const {chromium}=await import(process.env.SONIC_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
const records=[],audio=[];let cursor=0,rateLimited=false;
try{await Promise.all(Array.from({length:2},async()=>{const page=await browser.newPage();await page.setContent('<audio id="sample" muted></audio>');try{while(cursor<candidates.length){const c=candidates[cursor++];if(rateLimited){pending.push({recordingId:c.row.recording_id,reason:'Stopped after provider rate limit'});continue;}try{
 const r=await fetch(c.stream,{headers:{Range:`bytes=0-${maxBytes-1}`},signal:AbortSignal.timeout(15000),redirect:'error'});if(r.status===429)rateLimited=true;
 const range=r.headers.get('content-range')||'',type=r.headers.get('content-type')||'';
 if(r.status!==206||!range.startsWith(`bytes 0-${maxBytes-1}/`)||Number(range.split('/')[1])<=maxBytes||Number(r.headers.get('content-length'))!==maxBytes||!type.startsWith('audio/')){await r.body?.cancel();throw Error('Provider did not return a bounded partial audio sample: '+r.status);}
 const bytes=Buffer.from(await r.arrayBuffer());assert.equal(bytes.length,maxBytes);
 const played=await page.evaluate(async({base64,type})=>{const a=document.getElementById('sample');a.pause();a.removeAttribute('src');a.load();const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type}));a.src=url;a.muted=true;return new Promise(resolve=>{let done=false;function finish(ok){if(done)return;done=true;clearTimeout(timer);const result={ok,currentTime:a.currentTime,readyState:a.readyState,error:a.error?.code||null};a.pause();a.removeAttribute('src');a.load();URL.revokeObjectURL(url);a.onerror=a.ontimeupdate=null;resolve(result)}const timer=setTimeout(()=>finish(false),9000);a.onerror=()=>finish(false);a.ontimeupdate=()=>{if(a.currentTime>=0.55)finish(true)};a.play().catch(()=>finish(false));});},{base64:bytes.toString('base64'),type});
 assert.ok(played.ok&&!played.error&&played.currentTime>=0.55,'Actual browser playback did not progress');
 const verification={kind:'native-provider-sample',httpStatus:206,contentType:type,contentRange:range,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),browser:'chromium',currentTimeBefore:0,currentTimeAfter:played.currentTime,readyState:played.readyState,mediaError:played.error,checkedAt:new Date().toISOString(),widgetTested:false};
 records.push({row:{...c.row,source_tags:c.row.source_tags+';audio_browser_verified'},proof:{...c.proof,audioVerification:verification}});audio.push({recordingId:c.row.recording_id,artist:c.row.artist,song:c.row.song,...verification});console.log(JSON.stringify({artist:c.row.artist,song:c.row.song,bpm:c.row.bpm||null,seconds:played.currentTime,ok:true}));
 }catch(error){pending.push({artist:c.row.artist,song:c.row.song,recordingId:c.row.recording_id,reason:error.message});console.log(JSON.stringify({artist:c.row.artist,song:c.row.song,pending:error.message}));}}}finally{await page.close()}}));}finally{await browser.close()}
records.sort((a,b)=>a.row.artist.localeCompare(b.row.artist)||a.row.song.localeCompare(b.row.song));
const payload={version:1,style,records,identityAliases:[{artist:'FFT',canonicalArtist:'Lamat',evidenceUrl:'https://www.morphonic-records.com/releases/va-psychofluid/',evidenceNote:'The issuing label republishes the Japanese release notes identifying FFT as a Lamat alias.'},{artist:'Huicholity',canonicalArtist:'DJ Toltek',evidenceUrl:'https://www.morphonic-records.com/releases/va-psychofluid2/',evidenceNote:'The issuing label identifies Huicholity as DJ Toltek’s solo project.'}],performerMemberships:[],recordingParticipants:[]};
const counts=new Map();for(const {row}of records){const key=row.artist==='FFT'?'Lamat':row.artist;counts.set(key,(counts.get(key)||0)+1)}
const report={style,checkedAt,artists:counts.size,artistCredits:new Set(records.map(r=>r.row.artist)).size,recordings:records.length,artistsWithDepth:[...counts].filter(([,n])=>n>=2).length,metadataExactBpm:records.filter(r=>r.proof.bpmExact).length,sourceMethod:'Issuing-label Full-On Morning category + exact release tracklist, separate authorized distributor recording IDs, partial native-provider samples. No individual widget verification claimed.',audio,pending,excluded:[{artist:'Chronos',song:'Spyglass',reason:'Label identifies a Mexican artist; left pending instead of conflating with another same-name project.'},{reason:'Collaboration/remix rows omitted; original solo credits already provide sufficient independent artists.'}]};
await fs.writeFile(path.join(out,'audio-and-depth-report.json'),JSON.stringify(report,null,2));
assert.ok(counts.size>=10,'At least ten independent artist identities are required before publication');
await fs.writeFile(path.join(root,'data/full_on_morning-depth-reviewed-20261208.json'),JSON.stringify(payload,null,2)+'\n');
console.log(JSON.stringify({artists:report.artists,recordings:report.recordings,bpmExact:report.metadataExactBpm,pending:pending.length}));
