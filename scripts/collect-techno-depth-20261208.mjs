// Public primary-source collection for the four techno/trance depth files.
// No credentials, challenge bypasses or complete-recording downloads.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'.vercel/depth-20261208/techno');
await fs.mkdir(out,{recursive:true});
const live=process.argv.includes('--live');
let rateLimited=false;
const knownCaches=new Map([
 ['https://hypnotised.bandcamp.com/album/hypnotised-presents-progressive-trance','hypnotised.html'],
 ['https://movingpressure.bandcamp.com/album/moving-pressure-03','moving-pressure03.html'],
 ['https://iboga-beatspace.bandcamp.com/album/peak-time-techno-vol-01','iboga-peak1.html'],
 ['https://music4aliens.bandcamp.com/album/va-peak-time-v1','m4aliens-peak.html']
]);
const decode=s=>String(s).replace(/&quot;/g,'"').replace(/&#(?:0*39|x27);/gi,"'").replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const safeUrl=(url,base)=>{const u=new URL(url,base);u.search='';u.hash='';if(u.protocol!=='https:'||!u.hostname.endsWith('.bandcamp.com'))throw Error('Non-publisher URL');return u.href};
const fileKey=url=>createHash('sha256').update(url).digest('hex').slice(0,20);
async function html(url){const name=path.join(out,fileKey(url)+'.html');try{return await fs.readFile(name,'utf8')}catch{}if(knownCaches.has(url))return fs.readFile(path.join(out,knownCaches.get(url)),'utf8');if(!live||rateLimited)throw Error(rateLimited?'Stopped after provider rate limit':'No cached publisher page; --live is explicit');const r=await fetch(url,{signal:AbortSignal.timeout(18000),redirect:'follow'});if(r.status===429)rateLimited=true;if(!r.ok)throw Error('HTTP '+r.status);const b=await r.text();if(!b.includes('data-tralbum='))throw Error('No public tralbum');await fs.writeFile(name,b);return b;}
function parse(body,url){const match=body.match(/data-tralbum="([^"]+)"/);if(!match)throw Error('No public tralbum');const d=JSON.parse(decode(match[1]));const tags=[...body.matchAll(/<a[^>]*class="tag"[^>]*>([\s\S]*?)<\/a>/g)].map(m=>decode(m[1].replace(/<[^>]+>/g,''))).filter(Boolean);return{url,artist:d.current?.artist||d.artist,title:d.current?.title,about:d.current?.about||'',credits:d.current?.credits||'',tags,releaseDate:d.current?.release_date||d.album_release_date,artId:d.art_id,upc:d.current?.upc||'',albumId:d.current?.type==='album'?String(d.current.id):'',tracks:d.trackinfo||[]};}
const sources=[];
function add(style,url,label,evidenceKind='publisher_release_tags'){const canonical=safeUrl(url,url);if(!sources.some(s=>s.style===style&&s.url===canonical))sources.push({style,url:canonical,label,evidenceKind});}
const originals={hypnus:'https://hypnus.bandcamp.com',perc:'https://perctrax.bandcamp.com',sonicgroove:'https://sonicgroove.bandcamp.com'};
for(const [name,style,count]of[['hypnus','hypnotic_techno',19],['perc','industrial_techno',24],['sonicgroove','industrial_techno',24]]){
 let body;try{body=await fs.readFile(path.join(out,name+'.html'),'utf8')}catch{body=await html(originals[name]+'/music');await fs.writeFile(path.join(out,name+'.html'),body)}
 const items=JSON.parse(decode(body.match(/data-client-items="([^"]+)"/)[1]));const used=new Set();
 for(const item of items){if(used.size>=count)break;const artist=item.artist||'';if(!artist||used.has(norm(artist))||/(?:various|presents|admx|wormhole|secret initiative|\/| & )/i.test(artist)||/remix|remixed|rework|edit|anthology|compilation/i.test(item.title))continue;used.add(norm(artist));add(style,new URL(item.page_url,originals[name]).href,name==='hypnus'?'Hypnus Records':name==='perc'?'Perc Trax':'Sonic Groove');}
 if(name==='hypnus')for(const m of body.matchAll(/href="(\/album\/[^\"?]+)[^\"]*"/g))add(style,new URL(m[1],originals[name]).href,'Hypnus Records');
}
add('hypnotic_techno','https://movingpressure.bandcamp.com/album/moving-pressure-03','Moving Pressure');
add('industrial_techno','https://snorkenterprises.bandcamp.com/album/incorruptible-essence-2','Snork Enterprises','publisher_release_description');
add('industrial_techno','https://orphx.bandcamp.com/album/sacrifice-sonic-groove-2014','Orphx / Sonic Groove','publisher_release_description');
for(const volume of ['01','02'])add('peak_time_techno','https://iboga-beatspace.bandcamp.com/album/peak-time-techno-vol-'+volume,'Iboga Records / official Beatspace store','publisher_editorial_compilation');
add('peak_time_techno','https://music4aliens.bandcamp.com/album/va-peak-time-v1','Music4Aliens','publisher_editorial_compilation');
add('progressive_trance','https://hypnotised.bandcamp.com/album/hypnotised-presents-progressive-trance','Black Hole Recordings','publisher_editorial_compilation');
const observations=[],pending=[];let cursor=0;
await Promise.all(Array.from({length:2},async()=>{while(cursor<sources.length){const source=sources[cursor++];try{const d=parse(await html(source.url),source.url);const keyword=source.style.replaceAll('_','[ -]+');const directTag=d.tags.some(t=>new RegExp('^'+keyword+'$','i').test(t));const exactMention=new RegExp(keyword,'i').test(d.about);const explicitCompilation=source.evidenceKind==='publisher_editorial_compilation'&&new RegExp(keyword,'i').test(d.title+' '+d.about);
const valid=directTag||exactMention||explicitCompilation;
observations.push({...source,...d,evidenceAccepted:valid,evidenceBasis:directTag?'exact publisher release tag':explicitCompilation?'publisher names and describes this exact stylistic compilation':exactMention?'publisher description explicitly names the subgenre':'not established'});console.log(JSON.stringify({style:source.style,artist:d.artist,title:d.title,tags:d.tags,tracks:d.tracks.length,valid}));}catch(e){pending.push({...source,error:e.message});console.log(JSON.stringify({url:source.url,error:e.message}));}}}));
await fs.writeFile(path.join(out,'publisher-observations.json'),JSON.stringify(observations,null,2));await fs.writeFile(path.join(out,'pending-sources.json'),JSON.stringify(pending,null,2));
console.log(JSON.stringify({sources:sources.length,accepted:observations.filter(x=>x.evidenceAccepted).length,pending:pending.length}));
