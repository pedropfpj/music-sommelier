#!/usr/bin/env node
// Explicit, bounded Apple editorial research. Never calls Sonic APIs or reads credentials.
// A decoded provider preview is not browser playback: no audio_browser_verified tag is emitted.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const privateRoot = path.join(root, '.vercel/genre-expansion-20261209');
const cacheRoot = path.join(privateRoot, 'snapshots');
const selected = args.find(x => x.startsWith('--styles='))?.slice(9).split(',');
const limit = Math.min(24, Math.max(16, Number(args.find(x => x.startsWith('--limit='))?.slice(8)) || 24));
const mode = args.includes('--sources-only') ? 'sources' : args.includes('--metadata-only') ? 'metadata' : 'collect';
const reportPath = mode === 'collect' ? path.join(root, 'reports/web-genre-expansion-20261209.json') : path.join(privateRoot, `${mode}-report.json`);
const sha = value => createHash('sha256').update(value).digest('hex');
const norm = value => String(value || '').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, ' ').trim();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const source = (style, universe, country, slug, id, title) => ({style, universe, country, url:`https://music.apple.com/${country}/playlist/${slug}/${id}`, title});
export const sources = [
  source('hip_hop','hip_hop_rap','us','east-coast-hip-hop-essentials','pl.60f0ddb0b1ca423d9c30b5aa8f9d5f94','East Coast Hip-Hop Essentials'),
  source('rap_brasileiro','hip_hop_rap','br','hip-hop-nacional-essenciais','pl.7b0c6b5477194aaa9984b47497f8c03e','Hip-hop nacional: essenciais'),
  source('reggae','reggae_dub','us','all-reggae','pl.70e5370006504b09bff1119a281119f0','All Reggae'),
  source('roots_reggae','reggae_dub','us','roots-reggae-essentials','pl.1d0fca04f02349df8825a25d462db96a','Roots Reggae Essentials'),
  source('dub','reggae_dub','us','dub-essentials','pl.670df4df61b24072a35d436b4babe34b','Dub Essentials'),
  source('dancehall','reggae_dub','us','dancehall-essentials','pl.6f6a3b3ea84140d2accad4e8cba793e4','Dancehall Essentials'),
  source('pop','pop','us','pop-hits-2024','pl.f2ced88c99434a1785a2e343c7e116da','Pop Hits: 2024'),
  source('rnb','rnb_soul_funk','us','90s-r-b-essentials','pl.5c7a6dfe62c647849e9679dae0b6b560','’90s R&B Essentials'),
  source('soul','rnb_soul_funk','us','soul-singers-essentials','pl.07024a45d5714de0b8f4ca5bf9bad660','Soul Singers Essentials'),
  source('funk_soul','rnb_soul_funk','us','funk-essentials','pl.d3a816dac5504f4fa364ccab8ba40061','Funk Essentials'),
  source('mpb','brazilian','br','mpb-essenciais','pl.cf1df0f00f9b4ad7be939d6b9552a160','MPB: essenciais'),
  source('samba','brazilian','br','samba-essenciais','pl.fe95bd8edf2843448a546baee73a2590','Samba: essenciais'),
  source('bossa_nova','brazilian','us','bossa-nova-essentials','pl.0ba2b2f245a8436dba7b8120d8ade8c5','Bossa Nova Essentials'),
  source('forro','brazilian','br','forro-essenciais','pl.dc75888ebd894839b8853b1a446ef188','Forró: essenciais'),
  source('sertanejo','brazilian','br','sertanejo-essenciais','pl.f9c9ad85804a4a82b1e4c6cd6eebd5f2','Sertanejo: essenciais'),
  source('reggaeton','latin_caribbean','us','reggaetón-essentials','pl.6cfed0a93df843f9bb2b7c98a424bc52','Reggaetón Essentials'),
  source('salsa','latin_caribbean','us','classic-salsa-essentials','pl.9e77a60789ce44e4bcd1ddfacb6df700','Classic Salsa Essentials'),
  source('jazz','jazz_blues','us','cool-jazz-essentials','pl.59d68541a5a140c099f17ddf457345a6','Cool Jazz Essentials'),
  source('blues','jazz_blues','us','classic-blues-essentials','pl.d74e1e2a25bc4d8885599427ffdb1ed5','Classic Blues Essentials'),
  source('folk','folk_country_traditional','us','folk-essentials','pl.ced4e8788cab46e7982ba4a26e5211a7','Folk Essentials'),
  source('country','folk_country_traditional','us','country-jukebox-essentials','pl.7710a9f7931149e4a966dfb798ae5dc8','Country Jukebox Essentials'),
  source('afrobeats','african_global','us','afrobeats-essentials','pl.5f435f55d253405abe15d0348831887d','Afrobeats Essentials'),
  source('metal','rock_metal','us','classic-metal','pl.cd0d991ea9b74d6298e094799ea94ee7','Classic Metal'),
  source('classical','classical','us','contemporary-classical-essentials','pl.1c151020851142e4aabb6531e2a4f733','Contemporary Classical Essentials'),
];

async function atomic(file, value) {
  await fs.mkdir(path.dirname(file), {recursive:true});
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(value,null,2)}\n`, {mode:0o600});
  await fs.rename(tmp,file);
}
async function readJson(file, fallback = null) {try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
async function request(url, extra = []) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'sonic-genre-'));
  const body = path.join(dir,'body'), headers = path.join(dir,'headers');
  try {
    const {stdout} = await exec('/usr/bin/curl',['--location','--silent','--show-error','--max-time','35','--max-filesize','5242880','--dump-header',headers,'--output',body,'--write-out','%{http_code}',...extra,url],{maxBuffer:100000,timeout:40000});
    const status = Number(stdout), bytes = await fs.readFile(body), rawHeaders = await fs.readFile(headers,'utf8');
    const blocks = rawHeaders.trim().split(/\r?\n\r?\n/);const final = blocks.at(-1);
    const type = final.match(/^content-type:\s*([^\r\n]+)/im)?.[1] || '';
    if(status===429){await atomic(path.join(privateRoot,'provider-pause.json'),{checkedAt:new Date().toISOString(),hostname:new URL(url).hostname,status,reason:'provider_rate_limited_stop; no automatic restart or identity rotation'});throw Object.assign(new Error('provider_rate_limited_stop'),{status});}
    if(status<200 || status>=300)throw Object.assign(new Error(`provider_http_${status}`),{status});
    return {status,bytes,type,checkedAt:new Date().toISOString()};
  } finally {await fs.rm(dir,{recursive:true,force:true});}
}
function recordingId(value) {
  try {const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='music.apple.com'||u.username||u.password||u.port)return '';return u.searchParams.get('i')||u.pathname.match(/\/(\d+)\/?$/)?.[1]||'';}catch{return '';}
}
async function playlist(config) {
  const file = path.join(cacheRoot,`playlist-${config.style}.json`);
  const cached = await readJson(file);
  if(cached && cached.requestedUrl===config.url)return cached;
  const response = await request(config.url);
  const html = response.bytes.toString('utf8');
  const schemas = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].flatMap(m=>{const d=JSON.parse(m[1]);return Array.isArray(d)?d:[d,...(d['@graph']||[])];});
  const item = schemas.find(x=>x['@type']==='MusicPlaylist' && Array.isArray(x.track));
  if(!item || norm(item.name)!==norm(config.title) || !/^Apple Music\b/.test(item.author?.name||'') || new URL(item.url).pathname.split('/').at(-1)!==new URL(config.url).pathname.split('/').at(-1))throw new Error(`editorial_playlist_identity_mismatch:${config.style}:${item?.name||'missing'}`);
  const tracks = item.track.slice(0,60).map((track,index)=>({id:recordingId(track.url),name:track.name,url:track.url,duration:track.duration,position:index+1})).filter(t=>/^\d+$/.test(t.id));
  const result={requestedUrl:config.url,url:item.url,name:item.name,author:item.author.name,numTracks:item.numTracks,checkedAt:response.checkedAt,htmlSha256:sha(response.bytes),tracks};
  await fs.writeFile(path.join(cacheRoot,`playlist-${config.style}.html`),response.bytes,{mode:0o600});
  await atomic(file,result);return result;
}
async function lookup(ids,country) {
  const url=`https://itunes.apple.com/lookup?country=${country}&id=${ids.join(',')}`;
  const file=path.join(cacheRoot,`lookup-${country}-${sha(url)}.json`);
  const cached=await readJson(file);if(cached)return cached;
  const limiterFile=path.join(privateRoot,'lookup-limiter.json');const limiter=await readJson(limiterFile,{});
  if(limiter.stopped)throw new Error('lookup_pause_persists_after_provider_limit');
  await sleep(Math.max(0,3400-(Date.now()-(limiter.lastRequestAt||0))));
  await atomic(limiterFile,{lastRequestAt:Date.now(),stopped:false});
  try {const response=await request(url);const payload=JSON.parse(response.bytes);if(!Array.isArray(payload.results))throw new Error('invalid_lookup_payload');const result={url,country,checkedAt:response.checkedAt,status:response.status,results:payload.results};await atomic(file,result);return result;}
  catch(e){if(e.status===429)await atomic(limiterFile,{lastRequestAt:Date.now(),stopped:true,reason:e.message});throw e;}
}
async function verifyPreview(url) {
  const key=sha(url),file=path.join(cacheRoot,`preview-check-${key}.json`);const cached=await readJson(file);if(cached)return cached;
  const u=new URL(url);if(u.protocol!=='https:'||u.hostname!=='audio-ssl.itunes.apple.com'||!u.pathname.startsWith('/itunes-assets/AudioPreview'))throw new Error('preview_url_outside_strict_allowlist');
  const response=await request(url);if(!response.bytes.subarray(4,8).equals(Buffer.from('ftyp')))throw new Error('preview_not_mp4');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sonic-preview-decode-'));const input=path.join(dir,'preview.m4a'),output=path.join(dir,'preview.wav');
  try {
    await fs.writeFile(input,response.bytes,{mode:0o600});
    const info=await exec('/usr/bin/afinfo',[input],{timeout:15000,maxBuffer:20000});
    const duration=Number(info.stdout.match(/estimated duration:\s*([\d.]+)/)?.[1]);
    if(!(duration>=1 && duration<=95))throw new Error('invalid_preview_duration');
    await exec('/usr/bin/afconvert',[input,output,'-f','WAVE','-d','LEI16'],{timeout:15000,maxBuffer:20000});
    const decoded=await fs.stat(output);if(decoded.size<44100)throw new Error('preview_decode_empty');
    const result={url,httpStatus:response.status,contentType:response.type,bytes:response.bytes.length,sha256:sha(response.bytes),checkedAt:response.checkedAt,decode:{method:'macOS afinfo + afconvert to PCM (temporary files deleted)',durationSec:duration,decodedBytes:decoded.size,succeeded:true},browserPlaybackVerified:false};await atomic(file,result);return result;
  }finally{await fs.rm(dir,{recursive:true,force:true});}
}
async function main() {
  await fs.mkdir(cacheRoot,{recursive:true});
  const pause=await readJson(path.join(privateRoot,'provider-pause.json'));if(pause)throw new Error(`Provider collection remains paused after429 from ${pause.hostname}; do not restart to evade the limit.`);
  if(selected?.some(style=>!sources.some(s=>s.style===style)))throw new Error('Unknown requested style');
  const configs=sources.filter(s=>!selected||selected.includes(s.style));
  const report={version:1,checkedAt:new Date().toISOString(),source:'web_genres_reviewed_20261209',mode,minimumArtists:6,targetArtists:10,targetTracks:limit,maximumPlaylistCandidates:60,maximumTracksPerArtistId:2,previewConcurrency:3,lookupsPerMinuteLimit:18,browserPlaybackVerified:false,styles:{},issues:[]};
  const playlists=new Map();
  for(const config of configs){try{const p=await playlist(config);playlists.set(config.style,p);report.styles[config.style]={universe:config.universe,evidenceUrl:p.url,playlistName:p.name,playlistAuthor:p.author,playlistTracks:p.numTracks,candidates:p.tracks.length,checkedAt:p.checkedAt,htmlSha256:p.htmlSha256};console.log(`SOURCE | ${config.style} | ${p.tracks.length} bounded candidates`);}catch(e){report.issues.push({style:config.style,phase:'source',reason:e.message});if(e.status===429)throw e;}}
  if(mode==='sources'){await atomic(reportPath,report);return;}
  const metadata=new Map();
  for(const country of ['us','br']){
    const ids=[...new Set(configs.filter(c=>c.country===country).flatMap(c=>playlists.get(c.style)?.tracks.map(t=>t.id)||[]))];
    for(let i=0;i<ids.length;i+=150){const batch=await lookup(ids.slice(i,i+150),country);for(const row of batch.results)if(row.kind==='song')metadata.set(`${country}:${row.trackId}`,{row,lookupUrl:batch.url,checkedAt:batch.checkedAt});console.log(`LOOKUP | ${country} | ${i+Math.min(150,ids.length-i)}/${ids.length}`);}
  }
  for(const config of configs){
    const p=playlists.get(config.style);if(!p)continue;
    const eligible=[];const excluded=[];const seenCandidateIds=new Set();
    for(const candidate of p.tracks){if(seenCandidateIds.has(candidate.id))continue;seenCandidateIds.add(candidate.id);const item=metadata.get(`${config.country}:${candidate.id}`),t=item?.row;
      if(!t || String(t.trackId)!==candidate.id || norm(t.trackName)!==norm(candidate.name) || recordingId(t.trackViewUrl)!==candidate.id || !Number.isSafeInteger(t.artistId) || !t.artistName || !t.previewUrl || !t.artworkUrl100){excluded.push({id:candidate.id,song:candidate.name,reason:'provider_identity_preview_or_artwork_missing_or_changed'});continue;}
      eligible.push({candidate,...item});
    }
    const styleReport=report.styles[config.style];Object.assign(styleReport,{metadataEligible:eligible.length,excluded});
    if(mode==='metadata')continue;
    const groups=new Map();for(const item of eligible){const list=groups.get(item.row.artistId)||[];list.push(item);groups.set(item.row.artistId,list);}
    const ordered=[];for(let round=0;round<2;round++)for(const items of groups.values())if(items[round])ordered.push(items[round]);
    const records=[];const previewChecks=[];
    for(let offset=0;offset<ordered.length && records.length<limit;offset+=3){
      const checked=await Promise.all(ordered.slice(offset,offset+3).map(async item=>{try{return{item,check:await verifyPreview(item.row.previewUrl)};}catch(error){return{item,error};}}));
      // Finish the bounded in-flight batch before stopping; never schedule another after429.
      if(checked.some(result=>result.error?.status===429))throw Object.assign(new Error('provider_rate_limited_stop'),{status:429});
      for(const {item,check,error} of checked){if(records.length>=limit)break;const {row:t,candidate}=item;
      try{if(error)throw error;const id=String(t.trackId),recordingUrl=new URL(t.trackViewUrl);recordingUrl.searchParams.delete('uo');recordingUrl.searchParams.delete('at');
        const tags=['web_genres_v1','recording_identity_verified','editorial_membership_verified','provider_preview_verified'];
        const row={universe:config.universe,style:config.style,artist:t.artistName,song:t.trackName,preview_url:t.previewUrl,cover_art_url:t.artworkUrl100,release_date:t.releaseDate?.slice(0,10)||'',duration_sec:String(Math.round(t.trackTimeMillis/1000)),artist_genre:config.style,confidence:'high',genre_evidence_url:p.url,source_url:recordingUrl.href,recording_id:`apple_music:${id}`,source_tags:[...tags,'bpm_unknown','vocals_unknown'].join(';'),source:'web_genres_reviewed_20261209'};
        const proof={style:config.style,artist:row.artist,song:row.song,recordingUrl:row.source_url,evidenceUrl:p.url,recordingId:row.recording_id,provider:'apple_music',evidenceLabel:`Exact recording selected by ${p.author} in ${p.name}; broad ${config.style} editorial membership only`,previewUrl:row.preview_url,itunesCountry:config.country,appleTrackId:id,artistExternalId:String(t.artistId),requiredTags:tags,checkedAt:check.checkedAt,editorialMembership:{playlistId:new URL(p.url).pathname.split('/').at(-1),playlistName:p.name,author:p.author,position:candidate.position,recordingUrl:candidate.url,recordingId:`apple_music:${candidate.id}`,checkedAt:p.checkedAt,htmlSha256:p.htmlSha256},providerMetadata:{checkedAt:item.checkedAt,country:config.country,primaryGenreName:t.primaryGenreName||'',coverArtUrl:t.artworkUrl100},previewCheck:{httpStatus:check.httpStatus,contentType:check.contentType,bytes:check.bytes,sha256:check.sha256,decode:check.decode,browserPlaybackVerified:false}};
        records.push({row,proof});previewChecks.push({recordingId:row.recording_id,artist:row.artist,song:row.song,bytes:check.bytes,decodedSeconds:check.decode.durationSec});console.log(`VERIFIED | ${config.style} | ${records.length}/${limit} | ${t.artistName} — ${t.trackName}`);
      }catch(e){excluded.push({id:String(t.trackId),artist:t.artistName,song:t.trackName,phase:'preview',reason:e.message});if(e.status===429)throw e;}
      }
    }
    const artistIds=new Set(records.map(r=>r.proof.artistExternalId));Object.assign(styleReport,{tracks:records.length,artists:artistIds.size,previewChecks,approved:records.length>=6&&artistIds.size>=6,targetMet:records.length>=16&&artistIds.size>=10});
    if(styleReport.approved){const file=`data/${config.style.replaceAll('_','-')}-genre-reviewed-20261209.json`;await atomic(path.join(root,file),{version:1,style:config.style,checkedAt:new Date().toISOString(),records,identityAliases:[],performerMemberships:[],recordingParticipants:[]});styleReport.catalogPath=file;}else report.issues.push({style:config.style,phase:'coverage',reason:'minimum_six_distinct_artist_ids_not_met'});
    await atomic(reportPath,report);
  }
  report.finishedAt=new Date().toISOString();report.totalTracks=Object.values(report.styles).reduce((sum,s)=>sum+(s.tracks||0),0);report.approvedStyles=Object.values(report.styles).filter(s=>s.approved).length;await atomic(reportPath,report);console.log(`DONE | ${report.approvedStyles} approved styles | ${report.totalTracks} decoded provider previews | browser playback not tested`);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(args.includes('--help'))console.log('Usage: node scripts/collect-web-genre-expansion.mjs [--styles=hip_hop,dub] [--limit=24] [--sources-only|--metadata-only]\nBounded official Apple editorial/ID research; cached evidence retained under .vercel/genre-expansion-20261209. At most18lookup requests/minute; three preview GET/decode workers. Stops persistently after429. Never calls Sonic APIs, account endpoints, or browser playback.');
  else main().catch(async error=>{await fs.mkdir(privateRoot,{recursive:true});await atomic(path.join(privateRoot,'collection-error.json'),{checkedAt:new Date().toISOString(),reason:error.message,status:error.status||null});console.error(error.message);process.exitCode=1;});
}
