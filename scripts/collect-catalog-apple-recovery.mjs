#!/usr/bin/env node
import { approvedHistoricalPreview } from './apple-swipe-historical-assets.mjs';
// Candidate research only. Never changes catalog rows, activates a provider,
// claims cross-provider equivalence, or treats a search page as playable audio.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {reserveProviderResearchSlot,pauseProviderResearch} from './research-provider-throttle.mjs';
import {REVIEWED_RUNTIME_SOURCES} from './catalog-runtime-sources.mjs';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),exec=promisify(execFile);
const privateRoot=path.join(root,'.vercel/genre-depth-audit-20261209/apple-recovery');
const cache=path.join(privateRoot,'artist-search');
const reportPath=path.join(root,'reports/catalog-apple-recovery-candidates-20261209.json');
const args=process.argv.slice(2);
const opt=(key,def='')=>args.find(value=>value.startsWith(`--${key}=`))?.slice(key.length+3)||def;
const maxArtists=Math.max(1,Number(opt('max-artists','10000'))||10000);
const onlyStyles=opt('styles').split(',').filter(Boolean);
const norm=value=>String(value||'').normalize('NFKC').replace(/&amp;/gi,'&').replace(/[’‘]/g,"'").replace(/[–—]/g,'-').toLowerCase().replace(/\s+/g,' ').trim();
const digest=value=>createHash('sha256').update(value).digest('hex');
const json=async(file,fallback=null)=>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw error;}};
async function atomic(file,value){await fs.mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+process.pid+'.tmp';await fs.writeFile(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600});await fs.rename(temp,file);}
function appleId(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='music.apple.com'||u.username||u.password||u.port)return'';if(/^\/[a-z]{2}\/song\/[^/]+\/\d+\/?$/i.test(u.pathname))return u.pathname.match(/\/(\d+)\/?$/)[1];if(/^\/[a-z]{2}\/album\/[^/]+\/\d+\/?$/i.test(u.pathname)&&/^[1-9]\d*$/.test(u.searchParams.get('i')||''))return u.searchParams.get('i');return'';}catch{return'';}}
function previewAllowed(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['audio-ssl.itunes.apple.com','audio-ssl.mzstatic.com'].includes(u.hostname)&&u.pathname.startsWith('/itunes-assets/AudioPreview');}catch{return false;}}
function artworkAllowed(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^is\d+(?:-ssl)?\.mzstatic\.com$/i.test(u.hostname);}catch{return false;}}
export function isFreshResearchCache(saved,artist,url,now=Date.now()){
 const age=now-Date.parse(saved?.checkedAt);
 return Boolean(saved&&saved.artist===artist&&saved.url===url&&saved.status===200&&Array.isArray(saved.results)&&Number.isFinite(age)&&age>=0&&age<86400000);
}

async function searchArtist(artist){
 const query=new URLSearchParams({term:artist,entity:'song',attribute:'artistTerm',limit:'200',country:'us'});
 const url='https://itunes.apple.com/search?'+query;
 const key=digest(norm(artist)),file=path.join(cache,key+'.json'),saved=await json(file);
 if(isFreshResearchCache(saved,artist,url))return saved;
 await reserveProviderResearchSlot('itunes');
 const headerPath=path.join(privateRoot,'headers-'+process.pid+'.tmp');
 let stdout,headers='';
 try{
  ({stdout}=await exec('/usr/bin/curl',['--silent','--show-error','--location','--max-time','40','--max-filesize','3145728','--dump-header',headerPath,'--write-out','\n%{http_code}',url],{timeout:45000,maxBuffer:4*1024*1024}));
  headers=await fs.readFile(headerPath,'utf8');
 }finally{await fs.rm(headerPath,{force:true});}
 const split=stdout.lastIndexOf('\n'),status=Number(stdout.slice(split+1)),body=stdout.slice(0,split);
 if(status===403||status===429){
  const retryAfter=headers.match(/^retry-after:\s*([^\r\n]+)/im)?.[1]||null;
  await atomic(path.join(privateRoot,'rejections',key+'.json'),{artist,url,status,checkedAt:new Date().toISOString(),retryAfter,bodySha256:digest(body),bodyExcerpt:body.slice(0,1500)});
  await pauseProviderResearch('itunes',`HTTP${status} during catalog recovery`,{endpoint:'search',retryAfter});
  throw Object.assign(new Error(`iTunes HTTP${status}; research paused persistently`),{providerPaused:true});
 }
 if(status!==200)throw new Error('iTunes search HTTP'+status);
 const payload=JSON.parse(body);if(!Array.isArray(payload.results))throw Object.assign(new Error('Invalid iTunes search contract; inspect the response before another query'),{stopResearch:true});
 const result={artist,url,status,checkedAt:new Date().toISOString(),resultCount:payload.resultCount,bodySha256:digest(body),results:payload.results};await atomic(file,result);return result;
}

export function selectRecoveryCandidate(row,candidates){
 const duration=Number(row.duration_sec);
 if(!(duration>0))return{status:'missing_original_duration',candidates:[]};
 const matches=candidates.filter(value=>value.kind==='song'&&String(value.trackId)===appleId(value.trackViewUrl)&&
  norm(value.artistName)===norm(row.artist)&&norm(value.trackName)===norm(row.song)&&
  Math.abs(Number(value.trackTimeMillis)/1000-duration)<=2.1&&
  (previewAllowed(value.previewUrl)||approvedHistoricalPreview(value.trackId,value.previewUrl))&&artworkAllowed(value.artworkUrl100));
 const distinct=[...new Map(matches.map(value=>[String(value.trackId),value])).values()];
 if(!distinct.length)return{status:'no_exact_artist_title_version_duration_match',candidates:[]};
 if(distinct.length===1)return{status:'metadata_matched_candidate',candidate:distinct[0],selection:'single_exact_provider_match',candidates:distinct};
 // An identical preview asset is evidence about these provider editions, not
 // an assertion that a different provider's recording ID is interchangeable.
 if(new Set(distinct.map(value=>value.previewUrl)).size===1)return{status:'metadata_matched_candidate',candidate:distinct.sort((a,b)=>Number(a.trackId)-Number(b.trackId))[0],selection:'identical_provider_preview_asset_across_editions',candidates:distinct};
 // A record label is not an album. Only an explicitly typed release title
 // can discriminate editions; legacy row.label must never fill that role.
 const knownAlbum=row.album_title||row.release_title||'';
 const albumMatches=knownAlbum?distinct.filter(value=>norm(value.collectionName)===norm(knownAlbum)):[];
 if(albumMatches.length===1)return{status:'metadata_matched_candidate',candidate:albumMatches[0],selection:'exact_known_release_name_and_duration',candidates:distinct};
 return{status:'ambiguous_provider_editions_requires_review',candidates:distinct};
}

async function main(){
 await fs.mkdir(cache,{recursive:true});
 const manifest=await json(path.join(root,'data/runtime-catalog-v1/manifest.json'));
 const appSource=await fs.readFile(path.join(root,'app.js'),'utf8'),app=createAppRuntimeTestContext(appSource);
 const independentReviewed=new Set();
 for(const [file]of REVIEWED_RUNTIME_SOURCES){const data=await json(path.join(root,file));for(const item of data?.records||[])independentReviewed.add(`${item.row.style}|${norm(item.row.artist)}|${norm(item.row.song)}|${item.row.recording_id}`);}
 const targets=[],sourceHashes={};
 for(const [style,relative]of Object.entries(manifest.styles)){
  if(onlyStyles.length&&!onlyStyles.includes(style))continue;
  const file='data/runtime-catalog-v1/'+relative,bytes=await fs.readFile(path.join(root,file));sourceHashes[file]=digest(bytes);
  for(const row of JSON.parse(bytes)){
   if(previewAllowed(row.preview_url))continue;
   if(independentReviewed.has(`${style}|${norm(row.artist)}|${norm(row.song)}|${row.recording_id}`))continue;
   if(row.recording_id&&!row.recording_id.startsWith('deezer:'))continue;
   const original={...row,deezerTrackId:row.deezer_track_id,catalogMetadata:row};
   const blocked=app.trackBlockedForStyle(style,original);
   targets.push({row,rowHash:digest(JSON.stringify(row)),caseKey:digest(JSON.stringify([style,row.recording_id||row.deezer_track_id||'',row.artist,row.song,row])),blockedByOriginalQuarantine:blocked});
  }
 }
 const groups=new Map();for(const target of targets){if(target.blockedByOriginalQuarantine)continue;const key=norm(target.row.artist);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(target);}
 const priorityStyles=new Set(['afro_house','ambient_techno','breakcore','deep_techno','downtempo','electro','garage_house','hard_techno','jackin_house','jungle','liquid_dnb','melodic_techno','minimal_techno','neurofunk','organic_house','synthwave','tribal_techno','uk_garage']);
 const artists=[...groups.values()].sort((a,b)=>Number(b.some(target=>priorityStyles.has(target.row.style)))-Number(a.some(target=>priorityStyles.has(target.row.style)))||b.length-a.length||a[0].row.artist.localeCompare(b[0].row.artist)).slice(0,maxArtists);
 const report={version:1,kind:'candidate_research_not_a_playback_or_equivalence_approval',checkedAt:new Date().toISOString(),originalRows:targets.length,artistsPlanned:artists.length,sourceHashes,matchingContract:'Exact normalized full artist and title (version qualifiers preserved), original full-track duration within2.1s; ambiguous editions are withheld unless exact known release or identical Apple preview asset. No Deezer activation or cross-provider equivalence claim.',results:targets.filter(target=>target.blockedByOriginalQuarantine).map(target=>({...target,status:'original_recording_quarantined_do_not_reactivate'})),artists:[],issues:[]};
 if(args.includes('--plan-only')){console.log(JSON.stringify({rows:targets.length,artists:artists.length,quarantined:report.results.length,firstArtists:artists.slice(0,12).map(items=>({artist:items[0].row.artist,rows:items.length}))}));return;}
 for(const group of artists){const artist=group[0].row.artist;
  try{
   const evidence=await searchArtist(artist),rows=[];
   for(const target of group){const selected=selectRecoveryCandidate(target.row,evidence.results);const record={...target,status:selected.status,metadataEvidence:{url:evidence.url,checkedAt:evidence.checkedAt,sha256:evidence.bodySha256},candidateCount:selected.candidates.length};
    if(selected.candidate){const t=selected.candidate;record.candidate={recordingId:'apple_music:'+t.trackId,artist:t.artistName,song:t.trackName,durationSec:Number(t.trackTimeMillis)/1000,collection:t.collectionName||'',recordingUrl:t.trackViewUrl,previewUrl:t.previewUrl,coverArtUrl:t.artworkUrl100,releaseDate:t.releaseDate||'',providerArtistId:String(t.artistId),selection:selected.selection};record.noCrossProviderAlias=true;record.audioAvailability='not_yet_checked';}
    else if(selected.candidates.length)record.ambiguousEditions=selected.candidates.map(t=>({id:t.trackId,album:t.collectionName,durationSec:Number(t.trackTimeMillis)/1000,previewUrl:t.previewUrl}));
    rows.push(record);
   }
   report.results.push(...rows);report.artists.push({artist,rows:group.length,candidates:rows.filter(r=>r.candidate).length,checkedAt:evidence.checkedAt});
   await fs.appendFile(path.join(privateRoot,'research-journal.jsonl'),JSON.stringify({at:new Date().toISOString(),artist,evidence:recordEvidence(evidence),results:rows})+'\n',{mode:0o600});
   console.log(`ARTIST | ${report.artists.length}/${artists.length} | ${artist} | ${rows.filter(r=>r.candidate).length}/${group.length} exact metadata candidates`);
  }catch(error){report.issues.push({artist,reason:error.message});await atomic(reportPath,report);if(error.providerPaused||error.stopResearch||/rate limited|research is paused/.test(error.message))throw error;console.log(`UNCONFIRMED | ${artist} | ${error.message}`);}
  report.progress={processedArtists:report.artists.length,plannedArtists:artists.length,processedRows:report.results.length,candidates:report.results.filter(row=>row.candidate).length};
  await atomic(path.join(privateRoot,'progress.json'),report.progress);
  if(report.artists.length%25===0)await atomic(reportPath,report);
 }
 report.finishedAt=new Date().toISOString();report.complete=report.artists.length===artists.length;await atomic(reportPath,report);console.log(JSON.stringify({complete:report.complete,...report.progress}));
}
function recordEvidence(evidence){return{url:evidence.url,checkedAt:evidence.checkedAt,sha256:evidence.bodySha256};}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(args.includes('--help'))console.log('Usage: node scripts/collect-catalog-apple-recovery.mjs [--plan-only] [--max-artists=25] [--styles=id,id]. Public Apple artist search with shared15/minthrottle. Candidate research only; no data/app/provider activation or playback claims.');
 else await main();
}
