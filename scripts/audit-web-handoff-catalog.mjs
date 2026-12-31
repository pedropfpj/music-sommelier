// Read-only catalog/selector audit. No HTTP, media, account, or product writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
const require = createRequire(import.meta.url);
const discovery = require('../discovery-experience.js');
const dir = 'reports/web-handoff-20261231';
const sha = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const hashes = {};
async function read(file) {
  const bytes = await fs.readFile(file);
  hashes[file] = createHash('sha256').update(bytes).digest('hex');
  return JSON.parse(bytes);
}
const manifest = await read('data/runtime-catalog-v1/manifest.json');
const core = await read('data/runtime-catalog-v1/' + manifest.core);
const old = JSON.parse(await fs.readFile('reports/catalog-next-sources-20261105/catalog-v25-audit.json'));
const oldByStyle = new Map(old.styles.map(row => [row.style,row]));
const original99 = new Set(old.styles.filter(row => row.eligibleArtists < 10).map(row => row.style));
assert.equal(original99.size,99);
class DomNode {
  constructor(tag='option') { this.tag=tag; this.children=[]; this.dataset={}; this.value=''; }
  append(...nodes) { for(const node of nodes) { if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(item=>item!==node);node.parentElement=this;this.children.push(node); } }
  insertBefore(node,ref) { this.append(node);const i=this.children.indexOf(ref);if(i>=0){this.children.pop();this.children.splice(i,0,node);} }
  get options() {return this.children.flatMap(n=>n.tag==='option'?[n]:n.options);}
  querySelector(s) {return this.children.find(n=>s==='[data-web-genre-group]'?n.dataset.webGenreGroup:s==='[data-web-rock-wave]'?n.dataset.webRockWave:s==='optgroup'&&n.tag==='optgroup')||null;}
}
function context(style) {
  const c=createAppRuntimeTestContext();
  c.window.location.protocol='http:';c.window.SonicDiscoveryExperience=discovery;
  c.document.documentElement.dataset.webAudience='true';
  c.document.createElement=tag=>new DomNode(tag);c.styleEl=new DomNode('select');
  for(const id of Object.keys(c.STYLE_BPM_RULES)){const n=new DomNode();n.value=id;c.styleEl.append(n);}
  c.configureWebRockWaveDiscovery();c.configureWebGenreDiscovery();c.styleEl.value=style;
  assert.deepEqual([...new Set(c.styleEl.options.map(n=>n.value))].sort(),Object.keys(manifest.styles).sort());
  c.currentAuthUser={mode:'guest',username:'offline-handoff-audit'};
  c.lastPrefs={style,context:'',energy:'',bpm:'',vocals:''};
  c.fetch=async()=>{throw new Error('Network disabled for this metadata-only audit');};
  c.saveProgress=()=>{};c.saveDynamicCatalogCache=()=>{};
  let seed=42;c.Math=Object.assign(Object.create(Math),{random:()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)});
  return c;
}
// Conservative connected components: overlapping credits/collaborations cannot
// inflate the count. These app identity groups are not verified natural persons.
function artistGroups(c,tracks) {
  const parent=tracks.map((_,i)=>i),owners=new Map();
  const root=i=>parent[i]===i?i:(parent[i]=root(parent[i]));
  tracks.forEach((track,i)=>{
    const keys=c.reviewedCatalogRecording(track)?c.reviewedCatalogArtistKeys(track):c.artistMatchingKeys(track.artist);
    for(const key of keys){if(owners.has(key))parent[root(i)]=root(owners.get(key));else owners.set(key,i);}
  });
  return new Set(parent.map((_,i)=>root(i))).size;
}
const shared=context('afro_house');
const rawByStyle=new Map(),reviewedByStyle=new Map();
shared.finalizeExternalDatasetRuntimeMerge(shared.mergeExternalDatasetRows(JSON.parse(JSON.stringify(core)),'dataset_local_runtime_core'));
shared.externalDatasetImportDone=true;
const proofPaths={...shared.REVIEWED_STYLE_CATALOG_PATHS,...shared.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS};
for(const style of Object.keys(manifest.styles).sort()){
  const rows=await read('data/runtime-catalog-v1/'+manifest.styles[style]);
  assert.equal(rows.length,manifest.counts[style]);rawByStyle.set(style,rows);
  const payload=proofPaths[style]?await read(proofPaths[style]):null;
  const reviewed=payload?shared.registerReviewedStyleCatalog(style,payload):[];reviewedByStyle.set(style,reviewed);
  shared.mergeExternalDatasetRows([...reviewed,...rows],'dataset_local_runtime_'+style);
  shared.externalDatasetImportedStyles.add(style);
}
shared.finalizeExternalDatasetRuntimeMerge({tracksImported:1});
console.log('Complete runtime imported:',Object.keys(manifest.styles).length,'styles');
async function inspect(style) {
  const started=Date.now();
  const c=shared,rows=rawByStyle.get(style),reviewed=reviewedByStyle.get(style);
  c.styleEl.value=style;c.lastPrefs={style,context:'',energy:'',bpm:'',vocals:''};
  for(const name of ['seenTrackKeysMemory','seenRecordingIdsMemory','knownTrackTitlesMemory','seenArtistsMemory','discoveredArtistsInApp','knownArtistsMemory','rejectedArtists','blockedArtistsMemory'])c[name]=new Set();
  c.recentPresentedArtists=[];c.currentRecommendation=null;c.suggestionQueueTracks=[];
  const hydrated=[...c.catalogTracksForStyle(style)];
  const scoped=c.styleScopedEligibleTracks(c.lastPrefs);
  const ready=scoped.filter(t=>c.trackHasReadyPlaybackRoute(t));
  const rejected=hydrated.filter(t=>!c.isTrackEligibleForRecommendation(t)||!c.trackMatchesRequestedSubgenreEvidence(t,{style}));
  const counts={missingFineGenreEvidence:0,requestedStyleEvidence:0,artistAllowlist:0,explicitBpmMismatch:0,other:0};
  for(const t of rejected){
    let reason=false;
    if(!c.trackFineSubgenreHasRecommendationProof(t)){counts.missingFineGenreEvidence++;reason=true;}
    if(!c.trackMatchesRequestedSubgenreEvidence(t,{style})){counts.requestedStyleEvidence++;reason=true;}
    if(!c.artistAllowedForStyle(style,t.artist,t)){counts.artistAllowlist++;reason=true;}
    if(Number(t.bpmExact)>0&&!c.bpmFitsStyle(style,Number(t.bpmExact))){counts.explicitBpmMismatch++;reason=true;}
    if(!reason)counts.other++;
  }
  const reviewedRejected=reviewed.filter(row=>!scoped.some(t=>c.recommendationTrackKey(t)===c.recommendationTrackKey(row)));
  const hydratedAt=Date.now();
  const trace=[],violations=[];
  if(original99.has(style))for(let i=0;i<12;i++){
    const sets=c.buildGlobalTrackExclusionSet(),artists=c.buildGlobalArtistExclusionSet([c.currentRecommendation?.artist||'']);
    const next=c.hasReviewedStyleCatalog(style)?c.pickReviewedStyleRecommendation(c.lastPrefs,{sourceTrack:c.currentRecommendation}):c.pickRecommendation(c.lastPrefs,artists,artists,sets.keys,sets.titles);
    if(!next)break;
    assert.equal(typeof next.then,'undefined','Offline selector must be synchronous');
    const item={artist:next.artist,title:next.song,key:c.recommendationTrackKey(next),recordingId:c.reviewedCatalogRecording(next)?.recordingId||c.catalogTrackRecordingIds(next)[0]||null};
    if(next.style!==style||!c.isTrackEligibleForRecommendation(next)||!c.trackMatchesRequestedSubgenreEvidence(next,c.lastPrefs))violations.push('style_or_eligibility');
    if(trace.some(x=>x.key===item.key||(item.recordingId&&x.recordingId===item.recordingId)))violations.push('repeated_recording');
    trace.push(item);c.markRecommendationPresented(next);c.currentRecommendation=next;
  }
  return {style,previousEligibleArtists:oldByStyle.get(style)?.eligibleArtists??null,wasInOriginal99:original99.has(style),rawRows:rows.length,
    rawArtistCreditGroups:artistGroups(c,rows),hydratedRows:hydrated.length,eligibleRows:scoped.length,eligibleArtistGroups:artistGroups(c,scoped),
    readyRouteMetadataRows:ready.length,readyRouteArtistGroups:artistGroups(c,ready),reviewedRows:reviewed.length,reviewedRowsNotInScopedPool:reviewedRejected.length,
    reviewedExclusionExamples:reviewedRejected.slice(0,3).map(r=>({artist:r.artist,title:r.song})),rejectedRows:rejected.length,diagnosticCounts:counts,
    sequence:original99.has(style)?{maximum:12,delivered:trace.length,violations,trace}:null,playbackVerified:false,elapsedMs:Date.now()-started,hydrationMs:hydratedAt-started};
}
await fs.mkdir(dir,{recursive:true});
const chosen=process.argv.find(arg=>arg.startsWith('--styles='))?.slice(9).split(',')||[...original99];
assert.ok(chosen.every(style=>manifest.styles[style]));
const results=[];
for(const style of chosen.sort()){
  results.push(await inspect(style));
  await fs.writeFile(dir+'/catalog-progress.json',JSON.stringify({sourceCommit:sha,results},null,2)+'\n');
  if(global.gc)global.gc();
  console.log('Catalog styles assessed:',results.length,style,results.at(-1).elapsedMs+'ms');
}
for(const file of ['app.js','app.min.js','universal-music.js','web-genres.js','scripts/app-runtime-test-harness.mjs'])hashes[file]=createHash('sha256').update(await fs.readFile(file)).digest('hex');
const report={checkedAt:new Date().toISOString(),sourceCommit:sha,appVersion:'20261228adapt84',networkRequests:0,playbackVerified:false,
  method:'Complete bundled web runtime: actual core merge/finalize, all reviewed proof registrations and shard merges, final post-import guards, then styleScopedEligibleTracks. Guest presentation history reset per style. Conservative connected artist-credit groups including reviewed participant aliases. Up to 12 actual ranked selections for each of the original 99 only. This is full-hydration inventory, not a first-open per-style loading benchmark. IDs and receipts are local metadata, not independently reverified upstream; no streaming or media access.',
  sourceHashes:hashes,summary:{manifestStyles:Object.keys(manifest.styles).length,manifestTitleCount:manifest.catalogSummary.titleCount,stylesAssessed:results.length,atLeast10:results.filter(r=>r.eligibleArtistGroups>=10).length,below10:results.filter(r=>r.eligibleArtistGroups<10).length,original99NowAtLeast10:results.filter(r=>r.wasInOriginal99&&r.eligibleArtistGroups>=10).length,original99StillBelow10:results.filter(r=>r.wasInOriginal99&&r.eligibleArtistGroups<10).length,selected:results.reduce((n,r)=>n+(r.sequence?.delivered||0),0),selectionViolations:results.flatMap(r=>(r.sequence?.violations||[]).map(type=>({style:r.style,type})))},results};
await fs.writeFile(dir+'/catalog-current.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary));
assert.equal(report.summary.selectionViolations.length,0,'Selection violations require investigation');
