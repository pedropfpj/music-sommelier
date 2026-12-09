import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export const checkout=fileURLToPath(new URL('../../',import.meta.url));
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export const normalize=value=>String(value||'').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&amp;/g,'&').replace(/[^a-z0-9]+/g,' ').trim();
export function snapshotReader(revision='HEAD'){
 const git=(...args)=>execFileSync('git',args,{cwd:checkout,maxBuffer:32*1024*1024});
 const sha=git('rev-parse','--verify',revision+'^{commit}').toString().trim(),cache=new Map();
 const read=file=>{if(!cache.has(file))cache.set(file,git('show',`${sha}:${file}`));return cache.get(file);};
 const json=file=>JSON.parse(read(file).toString());
 const paths=git('ls-tree','-r','--name-only',sha,'--','data').toString().trim().split('\n');
 const manifest=json('data/runtime-catalog-v1/manifest.json'),rows=[],sourceHashes={};
 sourceHashes['data/runtime-catalog-v1/manifest.json']=hash(read('data/runtime-catalog-v1/manifest.json'));
 for(const style of Object.keys(manifest.styles).sort()){
  const file='data/runtime-catalog-v1/'+manifest.styles[style],entries=json(file);
  if(entries.length!==manifest.counts[style])throw new Error('Manifest row count mismatch: '+style);
  sourceHashes[file]=hash(read(file));
  entries.forEach((row,index)=>rows.push({style,index,row}));
 }
 const proofPaths=paths.filter(file=>!file.includes('/codex_dataset_pack_v14/')&&/(?:-reviewed-recordings|-depth-reviewed-\d+|-genre-reviewed-\d+|hardgroove-audio-reviewed-\d+)\.json$/.test(file));
 const proofs=[];
 for(const file of proofPaths){const payload=json(file);if(payload.version!==1||!Array.isArray(payload.records))continue;sourceHashes[file]=hash(read(file));proofs.push({file,payload});}
 const fingerprint=hash(JSON.stringify({sha,sourceHashes}));
 return{sha,manifest,rows,proofs,sourceHashes,fingerprint,read,json};
}
export function publicHttps(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url:null;}catch{return null;}}
export function directPreview(value){const url=publicHttps(value);if(!url)return null;let provider='other_https';if(/(^|\.)dzcdn\.net$/.test(url.hostname))provider='deezer_cdn';else if(url.hostname==='audio-ssl.itunes.apple.com')provider='apple_preview_cdn';else if(url.hostname==='p.scdn.co')provider='spotify_preview_cdn';else if(/(^|\.)(?:youtube\.com|youtu\.be|soundcloud\.com|bandcamp\.com|spotify\.com|music\.apple\.com)$/.test(url.hostname))return null;return{url:value,provider,host:url.hostname};}
export function directQueue(snapshot){
 const urls=new Map();
 for(const {style,index,row}of snapshot.rows){const direct=directPreview(row.preview_url);if(!direct)continue;const key=hash(direct.url);if(!urls.has(key))urls.set(key,{key,...direct,rows:[],styles:[],sources:[]});const item=urls.get(key);item.rows.push({style,index,artist:row.artist,song:row.song});if(!item.styles.includes(style))item.styles.push(style);if(!item.sources.includes(row.source))item.sources.push(row.source);}
 return [...urls.values()];
}
export function freshReceipts(snapshot,day=new Date().toISOString().slice(0,10)){
 const map=new Map();
 for(const {file,payload}of snapshot.proofs)for(const {row,proof}of payload.records){const check=proof?.previewCheck,at=check?.checkedAt||proof?.checkedAt;if(!check||row.preview_url!==proof.previewUrl||!at?.startsWith(day)||check.httpStatus!==200||check.decode?.succeeded!==true||!(Number(check.decode.durationSec)>=1&&Number(check.decode.durationSec)<=95)||!(Number(check.decode.decodedBytes)>=44100)||!(Number(check.bytes)>=128&&Number(check.bytes)<=8*1024*1024)||!/^audio\//i.test(check.contentType||'')||!/^[a-f0-9]{64}$/.test(check.sha256||''))continue;map.set(hash(proof.previewUrl),{url:proof.previewUrl,checkedAt:at,httpStatus:check.httpStatus,contentType:check.contentType,bytes:check.bytes,sha256:check.sha256,decode:check.decode,receiptSource:file,receiptSourceHash:snapshot.sourceHashes[file],evidenceKind:'same-day-committed-provider-receipt',browserPlaybackVerified:false});}
 return map;
}
