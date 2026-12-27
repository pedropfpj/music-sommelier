#!/usr/bin/env node
// Public editorial selections only. Run from the repo root on macOS.
// This release only adds rows to web-only catalogs. Native startup and other
// styles are excluded. Rebuild runtime shards separately after reviewing data.
// --inventory checks playlist membership and batches exact recording lookup.
// --collect verifies audio and artwork without playback. Raw media is never retained.
// --write emits the reviewed files from local receipts, with no provider calls.
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const {reserveProviderResearchSlot, pauseProviderResearch} = await import(
  pathToFileURL(path.resolve('scripts/research-provider-throttle.mjs'))
);
const exec = promisify(execFile);
// Pass --trap after the operation to use the two rap selections. Do not
// change the source set or the output of the December 17 release.
const trap = process.argv.includes('--trap');
const release = trap ? '20261221' : '20261217';
const cache = '.vercel/genre-expansion-'+release;
const sha = b => createHash('sha256').update(b).digest('hex');
const norm = s => String(s).normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const fromApple = value => {
  try {
    const u = new URL(value);
    if (u.origin === 'https://music.apple.com' && !u.username && !u.password)
      return u.searchParams.get('i') || u.pathname.split('/').at(-1);
  } catch {}
};
const genres = (trap ? [
  ['trap_brasileiro', 'hip_hop_rap', 'trap-stars-brasil', '9b1b842f97254ed6a8bcbcba73f48643'],
  ['trap_rap', 'hip_hop_rap', 'best-of-trap-music', 'cb04e91f6ca14ab4bc5ba6703224b326'],
  ['trap_rap', 'hip_hop_rap', 'trap-kingz', '5030c32a73e9459d82fae6f7b046d3ec'],
  ['trap_rap', 'hip_hop_rap', 'atlanta-hip-hop-essentials', 'de1a43425bce45149b9f0bb1b6c1eb7f'],
] : [
  ['ska', 'reggae_dub', 'classic-ska-essentials', 'c0b3613192a04f46881bfede20c8d475'],
  ['pagode', 'brazilian', 'pagode-essentials', '71d4464ae80d4bc7a9daf1d1bd31c1d4'],
  ['neo_soul', 'rnb_soul_funk', 'neo-soul-essentials', '01b52f2c73494c9a9e05c8aa6682e6f2'],
  ['thrash_metal', 'rock_metal', 'thrash-metal-essentials', '83ab864ad3ba45e4a84ed5b58739584d'],
  ['pop_punk', 'rock_metal', 'pop-punk-essentials', 'eee650f71b354e30a42531889ca5de25'],
  ['west_coast_hip_hop', 'hip_hop_rap', 'west-coast-hip-hop-essentials', 'b553cd52fbf249d1b9b0bfe3e0cff543'],
  ['alternative_hip_hop', 'hip_hop_rap', 'alternative-hip-hop-essentials', 'c50280b15852442ba25ca9949fa1a6a5'],
  ['bebop', 'jazz_blues', 'bebop-essentials', 'b92faec22e4d46da848df9ec3a516c6c'],
  ['electric_blues', 'jazz_blues', 'electric-blues-essentials', '6f41aaf9730e48f29a71d7d4866659ae'],
  ['thrash_metal', 'rock_metal', 'thrash-metal-essentials', '684ba68095d84b058bf786c21d0f1121'],
  ['pagode', 'brazilian', 'pagode-party', '95e2df83cb9d4054a76b16cc74507820'],
  ['soul_jazz', 'jazz_blues', 'soul-jazz-essentials', 'eef34de394f14df0a4c027ba3efefddf'],
  ['jazz_vocal', 'jazz_blues', 'jazz-vocal-essentials', '3143b27695214335a331ab93afc361e7'],
  ['folk_rock', 'folk_country_traditional', 'folk-rock-essentials', '59e1f98bd0a04136b7177224aa043104'],
]).map(([style,universe,slug,id])=>({
  style, universe, slug, playlistId: 'pl.'+id, url:'https://music.apple.com/us/playlist/'+slug+'/pl.'+id
}));
const read = async file => JSON.parse(await fs.readFile(file,'utf8'));
const save = async (file, data) => {
  const temp = file+'.'+process.pid+'.tmp';
  await fs.writeFile(temp, JSON.stringify(data,null,2)+'\n',{mode:0o600});
  await fs.rename(temp,file);
};
const command = process.argv[2];
const online = command==='--inventory' || command==='--collect';
if (!online && command!=='--write') throw Error('Use --inventory, --collect or --write');
await fs.mkdir(cache,{recursive:true});
async function receipt(key, fetchData) {
  const file = path.join(cache,key+'.json');
  try {
    const found=await read(file);
    const age=Date.now()-Date.parse(found.checkedAt);
    if (age>=0 && age<86400000) return found;
    if (!online) throw Error('Expired receipt for '+key+' — run --collect first');
  } catch(err) { if(err.code!=='ENOENT') throw err; }
  if (!online) throw Error('Missing receipt for '+key);
  const result = await fetchData();
  await save(file,result);
  return result;
}
let paused=false;
async function get(url, provider, check) {
  if (paused) throw Error('Collection paused');
  const u=new URL(url);
  assert.ok(!u.username&&!u.password&&!u.port&&u.protocol==='https:'&&!u.hash);
  if (!provider) assert.ok(u.hostname==='audio-ssl.itunes.apple.com'||/^is\d+-ssl\.mzstatic\.com$/.test(u.hostname));
  if(provider) await reserveProviderResearchSlot(provider);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'sonic-editorial-'));
  try {
    const file=path.join(dir,'payload');
    const {stdout}=await exec('/usr/bin/curl',['-q','--silent','--show-error','--max-time','25','--max-filesize','5242880',
      '--proto','=https','--output',file,'--write-out','%{http_code} %{content_type}',url],
      {timeout:30000,maxBuffer:1500});
    const status=Number(stdout.slice(0,3)), type=stdout.slice(4).split(';')[0];
    if(status===429) {
      paused=true;
      if(provider) await pauseProviderResearch(provider, 'HTTP 429 collecting genre additions');
      throw Error('Provider requested pause');
    }
    assert.equal(status,200,'Unexpected HTTP '+status+' from '+new URL(url).hostname);
    const bytes=await fs.readFile(file);
    return await check({file, dir, bytes, checkedAt:new Date().toISOString(),type, status});
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
}
async function editorial(c) {
  return receipt(c.playlistId,()=>get(c.url,'apple_music',({bytes,checkedAt})=>{
    const schemas=[...bytes.toString('utf8').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
      .flatMap(m=>{const v=JSON.parse(m[1]);return Array.isArray(v)?v:[v,...(v['@graph']||[])];});
    const p=schemas.find(v=>v['@type']==='MusicPlaylist' && Array.isArray(v.track));
    assert.ok(p && /^Apple Music\b/.test(p.author?.name||'') && fromApple(p.url)===c.playlistId,
      'Invalid editorial source for '+c.style+' ('+p?.author?.name+')');
    const tracks=p.track.slice(0,150).map((r,i)=>({id:fromApple(r.url),name:r.name,url:r.url,position:i+1})).filter(r=>/^\d+$/.test(r.id));
    return {url:p.url,name:p.name,playlistId:c.playlistId,author:p.author.name,htmlSha256:sha(bytes),checkedAt,tracks};
  }));
}
const playlists=[];
for(const c of genres) {
  try {
    const p=await editorial(c);
    assert.equal(norm(p.name).replace(/[^a-z0-9]/g,''),c.slug.replaceAll('-',''),c.style+': editorial title changed');
    assert.equal(p.playlistId,c.playlistId);
    assert.equal(fromApple(p.url),c.playlistId);
    console.log(c.style,p.name,p.author,p.tracks.length);
    playlists.push({c,p});
  } catch(e) {
    if(!online||paused)throw e;
    console.error('Missing editorial',c.style,e.message);
  }
}
assert.ok(playlists.length===genres.length, 'Every approved source is required');
const metadata=new Map();
for(const name of (await fs.readdir(cache)).sort()){
  if(!/^lookup-.*\.json$/.test(name)) continue;
  const {checkedAt,rows}=await read(path.join(cache,name));
  const age=Date.now()-Date.parse(checkedAt);
  if(!(age>=0&&age<86400000))continue;
  for(const row of rows){
    const id = String(row.trackId);
    if(!metadata.has(id)||metadata.get(id).checkedAt<checkedAt)metadata.set(id,{row,checkedAt});
  }
}
const all=[...new Set(playlists.flatMap(({p})=>p.tracks.map(t=>t.id)))].filter(id=>!metadata.has(id));
if(!online && all.length) throw Error('Run --collect to refresh missing metadata');
for(let i=0;i<all.length;i+=150) {
  const ids=all.slice(i,i+150),url='https://itunes.apple.com/lookup?country=us&id='+ids.join(',');
  const result=await receipt('lookup-'+sha(url),()=>get(url,'itunes',({bytes,checkedAt})=>{
    const rows=JSON.parse(bytes).results.filter(r=>r.kind==='song' && ids.includes(String(r.trackId)));
    return {checkedAt,rows};
  }));
  for(const row of result.rows) metadata.set(String(row.trackId), {row,checkedAt:result.checkedAt});
  console.log('iTunes metadata',Math.min(i+150,all.length),'of',all.length,'missing IDs');
}

const short = value => norm(String(value)).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const title = t => short(String(t).replace(/\s+[\(\[].*/,'').replace(/\s+-\s+.*(?:mix|version|live|edit|remaster).*/i,''));
const keyOfSong = (artist,song)=>short(artist)+'::'+title(song);
const runtime='data/runtime-catalog-v1/styles';
const requestedStyles=[...new Set(genres.map(c=>c.style))];
const used={ids:new Set(),links:new Set(),songs:new Set(),artists:new Set(),audio:new Set()};
for(const filename of (await fs.readdir(runtime)).sort()) {
  if(!filename.endsWith('.json')||requestedStyles.includes(filename.slice(0,-5))) continue;
  for(const t of await read(path.join(runtime,filename))){
    used.ids.add(t.recording_id);
    used.links.add(t.preview_url);
    used.songs.add(keyOfSong(t.artist,t.song));
    used.artists.add(short(t.artist));
  }
}
for(const filename of (await fs.readdir('data')).filter(name=>name.endsWith('-genre-reviewed-20261209.json'))){
  for(const t of (await read(path.join('data',filename))).records)used.audio.add(t.proof?.previewCheck?.sha256);
}
// Atlanta Hip-Hop is a broader playlist. Only these individually selected
// recordings belong here; never import by artist or playlist position.
const atlantaTrap = new Set([
  '1017055092','1445283827','1437955726','1615496274','1440887515',
  '342397538','1258976267','1017055104','1646233573','1240363526',
  '923167970','1444889033','1017551228','1440811146','393789588',
  '1146718345','497543105','1457014751','1416330944','1282013709',
  '1303426039','1440907429','1102577421','1446038287','1445309527',
  '511136467','1440929293','1095065281','1615496282','573271527',
  '1288346566','1133782372','393789890','1511936348','1476636943'
]);
function candidatesFor(style) {
  const ids=new Set(),songs=new Set(),artists=new Map(),eligible=[];
  for(const {c,p} of playlists.filter(x=>x.c.style===style)){
    for(const candidate of p.tracks) {
      const m=metadata.get(candidate.id), t=m?.row;
      if(!t || String(t.trackId)!==candidate.id || norm(t.trackName)!==norm(candidate.name) ||
        fromApple(t.trackViewUrl)!==candidate.id || !Number.isSafeInteger(t.artistId) ||
        !t.artistName || !t.trackName || !t.previewUrl || !t.artworkUrl100 || !(t.trackTimeMillis>60000) ||
        !/^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview/.test(t.previewUrl) ||
        !/^https:\/\/is\d+-ssl\.mzstatic\.com\/image\//.test(t.artworkUrl100)) continue;
      if (trap) {
        if(c.slug==='atlanta-hip-hop-essentials' && !atlantaTrap.has(candidate.id)) continue;
        if(!/^(?:Hip-Hop(?:\/Rap)?|(?:Alternative |Gangsta |Latin |Underground )?Rap|Dirty South)$/i.test(t.primaryGenreName) &&
            !(c.slug==='trap-kingz' && /^(?:Urbano latino|Latin)$/i.test(t.primaryGenreName)) &&
            !(c.slug==='trap-stars-brasil' && t.primaryGenreName==='Brazilian' && /^(?:Kayblack|Brandão85)\b/i.test(t.artistName))) continue;
      }
      const song=title(t.trackName), credit=short(t.artistName), key=keyOfSong(t.artistName,t.trackName);
      if(!song || !credit || ['variousartists','variosartistas','unknownartist'].includes(credit) ||
        ids.has(t.trackId) || used.ids.has('apple_music:'+t.trackId) || used.links.has(t.previewUrl) ||
        used.songs.has(key) || songs.has(song)) continue;
      ids.add(t.trackId);songs.add(song);
      const n=artists.get(t.artistId)||0;
      artists.set(t.artistId,n+1);
      eligible.push({candidate,row:t,playlist:p,config:c,metadataCheckedAt:m.checkedAt,depth:n,credit,key});
    }
  }
  return eligible.sort((a,b)=>Number(a.config.slug==='trap-kingz')-Number(b.config.slug==='trap-kingz') ||
    a.depth-b.depth || Number(used.artists.has(a.credit))-Number(used.artists.has(b.credit)) ||
    a.candidate.position-b.candidate.position);
}
if(command==='--inventory') {
  for(const style of requestedStyles) {
    const list=candidatesFor(style);
    console.log('Eligible',style,list.filter(t=>t.depth<2).length,'artists',list.filter(t=>!t.depth).length);
  }
  process.exit(0);
}
// A 30 s clip becomes 544 unsigned RMS measurements (four per column).
// No audio, channel samples, or inferred tempo are written to the catalog.
function rmsEnvelope(wav) {
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');
  let channels, rate, data;
  for (let i = 12; i + 8 <= wav.length;) {
    const type = wav.toString('ascii',i,i+4), bytes = wav.readUInt32LE(i+4);
    assert.ok(bytes <= wav.length - i - 8);
    if (type === 'fmt ') {
      const fmt = wav.readUInt16LE(i+8);
      assert.ok(fmt===1 || (fmt===65534 && bytes>=40 && wav.readUInt16LE(i+32)===1));
      channels = wav.readUInt16LE(i+10);
      rate = wav.readUInt32LE(i+12);
      assert.equal(wav.readUInt16LE(i+22),16);
    }
    if (type === 'data') data = wav.subarray(i+8,i+8+bytes);
    i += 8 + bytes + (bytes & 1);
  }
  assert.ok(data && [1,2].includes(channels) && rate>=8000);
  const frames = data.length / (channels * 2);
  assert.ok(Number.isInteger(frames) && frames > 544);
  const values = new Float32Array(544);
  for(let i=0; i<values.length; i++) {
    const a = Math.floor(i * frames / values.length) * channels;
    const b = Math.floor((i+1) * frames / values.length) * channels;
    let squares = 0;
    for (let j=a; j<b; j++) squares += wav.readInt16LE(j*2) ** 2;
    values[i] = Math.sqrt(squares / (b-a));
  }
  const high = Math.max(100, ...values);
  return { rms544: Buffer.from(values.map(v => Math.round(255*v/high))).toString('base64'),
    durationMs: Math.round(1000 * frames/rate) };
}

async function media(url,audio) {
  const item=await receipt((audio ? (trap ? 'rms-audio-' : 'audio-') : 'cover-')+sha(url),()=>get(url,null,async({file,dir,bytes,type,status,checkedAt})=>{
    const info={url,httpStatus:status,contentType:type,bytes:bytes.length,sha256:sha(bytes),checkedAt};
    const out=path.join(dir,audio?'decoded.wav':'decoded.png');
    const opts={timeout:15000,maxBuffer:65536};
    if(audio){
      assert.ok(/^audio\//i.test(type) && bytes.subarray(4,8).toString()==='ftyp');
      const metadata=await exec('/usr/bin/afinfo',[file],opts);
      const durationSec=Number(metadata.stdout.match(/estimated duration:\s*([\d.]+)/)?.[1]);
      assert.ok(durationSec>=10 && durationSec<=95);
      await exec('/usr/bin/afconvert',[file,out,'-f','WAVE','-d','LEI16'],opts);
      const decodedBytes=(await fs.stat(out)).size;
      assert.ok(decodedBytes>44000);
      const envelope=trap ? rmsEnvelope(await fs.readFile(out)) : null;
      if(trap) assert.ok(Math.abs(envelope.durationMs - durationSec*1000)<250);
      return {...info,...(trap ? {envelope} : {}),decode:{method:'macOS afinfo + afconvert to PCM (temporary files deleted)',durationSec,decodedBytes,succeeded:true},browserPlaybackVerified:false};
    }
    assert.ok(/^image\//i.test(type));
    const metadata=await exec('/usr/bin/sips',['-g','pixelWidth','-g','pixelHeight',file],opts);
    const width=Number(metadata.stdout.match(/pixelWidth:\s*(\d+)/)?.[1]);
    const height=Number(metadata.stdout.match(/pixelHeight:\s*(\d+)/)?.[1]);
    assert.ok(width>=100&&height>=100);
    await exec('/usr/bin/sips',['-s','format','png',file,'--out',out],opts);
    assert.ok((await fs.stat(out)).size>100);
    return {...info,decode:{method:'macOS sips to PNG (temporary files deleted)',width,height,succeeded:true}};
  }));
  assert.equal(item.url,url);
  assert.equal(item.httpStatus,200);
  assert.equal(item.decode?.succeeded,true);
  assert.ok((audio?/^audio\//:/^image\//).test(item.contentType));
  assert.match(item.sha256,/^[a-f0-9]{64}$/);
  return item;
}
async function check(item) {
  const {row:t}=item;
  const art=t.artworkUrl100.replace(/\/100x100bb\.jpg$/, '/600x600bb.jpg');
  try {
    const preview=await media(t.previewUrl,true);
    const cover=await media(art,false);
    return {item,preview,cover};
  } catch (e) {
    if(paused) throw e;
    console.error('Excluded',item.config.style,t.trackId,e.message.slice(0,150));
    return null;
  }
}
async function select(style) {
  const count=new Map(),credits=new Map(),selected=[];
  const candidates=candidatesFor(style);
  const available=item=> (count.get(item.row.artistId)||0)<2 && (credits.get(item.credit)||0)<2;
  while(selected.length<72 && candidates.length) {
    const batch=[];
    while(batch.length<Math.min(5,72-selected.length) && candidates.length) {
      const item=candidates.shift();
      if(available(item))batch.push(item);
    }
    const results=await Promise.all(batch.map(check));
    for(const entry of results) {
      if(!entry)continue;
      const {item,preview}=entry,t=item.row;
      if(!available(item)||used.audio.has(preview.sha256)||used.links.has(t.previewUrl))continue;
      used.ids.add('apple_music:'+t.trackId);used.links.add(t.previewUrl);used.songs.add(item.key);used.artists.add(item.credit);used.audio.add(preview.sha256);
      count.set(t.artistId,(count.get(t.artistId)||0)+1);
      credits.set(item.credit,(credits.get(item.credit)||0)+1);
      selected.push(entry);
    }
    if(!selected.length || selected.length%20===0) console.log('Progress',style,selected.length);
    if(!selected.length && batch.length>1)throw Error('Initial media batch failed');
  }
  console.log('Selected',style,selected.length,'artists',count.size,'credits',credits.size);
  assert.ok(count.size>=24 && credits.size>=24 && selected.length>=48,style+': insufficient verified catalog depth');
  return selected;
}
const groups=new Map();
for(const style of requestedStyles){
  const selected=await select(style);
  groups.set(style,selected);
}

// The app checks these bindings on ingest as well as at runtime. Do not infer
// tempo, energy, vocal content, or browser playback from provider metadata.
function recordFor({item,preview,cover}){
  const {candidate, row:t, playlist:p, config:{style,universe}, metadataCheckedAt}=item;
  const appleTrackId=String(t.trackId), recordingId='apple_music:'+appleTrackId;
  const recording=new URL(t.trackViewUrl);
  for (const parameter of ['uo','at']) recording.searchParams.delete(parameter);
  const tags=['web_genres_v1','recording_identity_verified','editorial_membership_verified','provider_preview_verified'];
  // This is the project's web genre contract ID. Use observation dates in the proof.
  const row={
    universe, style, artist:t.artistName, song:t.trackName,
    preview_url:t.previewUrl, cover_art_url:cover.url, release_date:t.releaseDate?.slice(0,10)||'',
    duration_sec:String(Math.round(t.trackTimeMillis/1000)), artist_genre:style, confidence:'high',
    genre_evidence_url:p.url, source_url:recording.href, recording_id:recordingId,
    source_tags:[...tags,'bpm_unknown','vocals_unknown'].join(';'), source:'web_genres_reviewed_20261209'
  };
  const {url:previewUrl,checkedAt,...previewCheck}=preview;
  const proof={
    ...(trap ? { appleCollectionId:String(t.collectionId), releaseTitle:t.collectionName } : {}),
    style, artist:row.artist, song:row.song, recordingUrl:row.source_url,
    evidenceUrl:p.url, recordingId, provider:'apple_music',
    evidenceLabel:'Recording selected by '+p.author+' in '+p.name,
    previewUrl, itunesCountry:'us', appleTrackId, artistExternalId:String(t.artistId),
    requiredTags:tags, checkedAt,
    editorialMembership:{
      playlistId:p.playlistId,playlistName:p.name,author:p.author,position:candidate.position,
      recordingUrl:candidate.url,recordingId,checkedAt:p.checkedAt,htmlSha256:p.htmlSha256
    },
    providerMetadata:{
      checkedAt:metadataCheckedAt, country:'us', primaryGenreName:t.primaryGenreName||'',
      coverArtUrl:cover.url, originalArtworkUrl100:t.artworkUrl100
    },
    previewCheck,coverCheck:cover
  };
  return {row, proof};
}
function payloadFor(style,selected) {
  const records=selected.map(recordFor);
  assert.ok(records.length>=48,style+': at least 48 songs needed');
  assert.ok(new Set(records.map(r=>r.proof.artistExternalId)).size>=24,style+': at least 24 performers needed');
  const checkedAt=records.flatMap(({proof})=>[proof.checkedAt,proof.coverCheck.checkedAt]).sort().at(-1);
  return {version:1,style,checkedAt,records,identityAliases:[],performerMemberships:[],recordingParticipants:[]};
}
if(command==='--write'){
  const {validateReviewedWebGenreCatalog}=await import(pathToFileURL(path.resolve('scripts/web-genre-catalog-validation.mjs')));
  const output=[];
  for(const [style,selected] of groups){
    const file='data/'+style.replaceAll('_','-')+'-genre-reviewed-'+release+'.json';
    const payload=payloadFor(style,selected);
    validateReviewedWebGenreCatalog(payload,style,file);
    output.push({file,payload});
  }
  for(const {file,payload} of output) {
    let existing = null;
    try { existing=await read(file); } catch (error) { if(error.code!=='ENOENT')throw error; }
    if (existing) assert.deepEqual(existing,payload,'Refusing to replace previous release '+file);
    else await save(file,payload);
  }
}
