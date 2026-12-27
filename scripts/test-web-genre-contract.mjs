import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import genres from '../web-genres.js';
import {WEB_GENRE_STYLES,WEB_GENRE_SOURCES,WEB_GENRE_CATALOG_SOURCE,REVIEWED_RUNTIME_SOURCES,REVIEWED_DEPTH_SOURCES,CATALOG_RUNTIME_SOURCE_FILES} from './catalog-runtime-sources.mjs';
import {LEGACY_STYLE_IDS,EXPECTED_WEB_STYLE_IDS,EXPECTED_WEB_GROUP_COUNT,assertStyleCatalogContract,isCompleteStyleSelection} from './style-catalog-contract.mjs';
import {mergeRows,runtimeCoreTracksForStyle} from './build-runtime-catalog.mjs';
import {isReviewedWebGenreRow} from './web-genre-catalog-validation.mjs';
const require=createRequire(import.meta.url);
const {readCatalog}=require('../web-style-picker.js');
assert.equal(genres.groups.length,10);assert.equal(WEB_GENRE_STYLES.size,49);assert.equal(LEGACY_STYLE_IDS.length,180);
assert.equal(EXPECTED_WEB_STYLE_IDS.length,229);assert.equal(EXPECTED_WEB_GROUP_COUNT,18);
assert.equal(new Set(EXPECTED_WEB_STYLE_IDS).size,229);assert.equal(REVIEWED_DEPTH_SOURCES.size,13,'The legacy13-style depth gate is separate');
assertStyleCatalogContract(EXPECTED_WEB_STYLE_IDS);
const additions = ["west_coast_hip_hop","alternative_hip_hop","ska","neo_soul","bebop","electric_blues","soul_jazz","jazz_vocal","pagode","folk_rock","thrash_metal","pop_punk"];
assert.deepEqual([...WEB_GENRE_STYLES.values()].filter(style => style.catalogPath.endsWith('-20261217.json')).map(style => style.id).sort(), additions.sort());
const rapTrap = ["trap_brasileiro", "trap_rap"];
assert.deepEqual([...WEB_GENRE_STYLES.values()].filter(style => style.catalogPath.endsWith('-20261221.json')).map(style => style.id).sort(), rapTrap);
assert.ok(genres.groups.find(group => group.id === 'hip_hop_rap').styles.filter(style => rapTrap.includes(style.id)).length === 2);
for (const id of rapTrap) {
  assert.equal(WEB_GENRE_STYLES.get(id).universe, 'hip_hop_rap');
  assert.ok(genres.related[id].includes(rapTrap.find(other => other !== id)));
  assert.ok(!genres.related[id].some(style => style === 'trap' || style === 'edm_trap'));
}
for (const id of [...additions, ...rapTrap]) assert.ok(genres.related[id]?.length >= 2, id + ': missing style neighbors');
for (const [id, neighbors] of Object.entries(genres.related)) {
  assert.ok(EXPECTED_WEB_STYLE_IDS.includes(id));
  assert.ok(Object.isFrozen(neighbors));
  assert.equal(new Set([id, ...neighbors]).size, neighbors.length + 1);
  for (const target of neighbors) assert.ok(EXPECTED_WEB_STYLE_IDS.includes(target), id + ': unknown neighbor ' + target);
}
assert.throws(()=>assertStyleCatalogContract(EXPECTED_WEB_STYLE_IDS.slice(1)),/complete|catalog/);
assert.equal(isCompleteStyleSelection(EXPECTED_WEB_STYLE_IDS),true);
assert.equal(isCompleteStyleSelection(LEGACY_STYLE_IDS),false,'A legacy-only audio run cannot claim the expanded catalog passed');
assert.equal(isCompleteStyleSelection([...EXPECTED_WEB_STYLE_IDS.slice(1),EXPECTED_WEB_STYLE_IDS[1]]),false);
for(const [id,style] of WEB_GENRE_STYLES){
  assert.equal(style.webOnly,true);assert.ok(Object.isFrozen(style));
  assert.equal(WEB_GENRE_SOURCES.get(style.catalogPath),id);assert.equal(REVIEWED_RUNTIME_SOURCES.get(style.catalogPath),id);
  assert.equal(CATALOG_RUNTIME_SOURCE_FILES.filter(file=>file===style.catalogPath).length,1);
  for(const lang of ['pt','en','es'])assert.ok(style.labels[lang]&&style.descriptions[lang]);
  const row={style:id,universe:style.universe,artist:'Reviewed Artist',song:'Exact Version',recording_id:'apple_music:123',source:WEB_GENRE_CATALOG_SOURCE,source_tags:style.requiredTags.join(';'),preview_url:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview123/sample.m4a'};
  const legacy={...row,source:'legacy',source_tags:'',recording_id:'deezer:999',deezer_track_id:'999',preview_url:'https://old.example/other-master.mp3',bpm:'128'};
  assert.equal(isReviewedWebGenreRow(row),true);
  for(const result of [mergeRows(row,legacy),mergeRows(legacy,row)]){assert.deepEqual(result,row);assert.equal(result.bpm,undefined);assert.equal(result.deezer_track_id,undefined);}
  assert.deepEqual(runtimeCoreTracksForStyle(id,[row,legacy]),[],'No row of a new style enters the startup/native core, including unreviewed substitutes');
  for(const change of [{source:'unapproved'},{universe:'electronic'},{source_tags:''},{style:'techno'}])assert.equal(isReviewedWebGenreRow({...row,...change}),false);
}
const option=value=>({value});
const makeGroup=(dataset,values)=>({dataset,label:'Group',querySelector:()=>option(values[0]),querySelectorAll:()=>values.map(option)});
const groups=[makeGroup({webGenreGroup:'hip_hop_rap'},['hip_hop','rap_brasileiro']),makeGroup({webRockWave:'true'},['rock']),makeGroup({},['techno'])];
assert.deepEqual(readCatalog({querySelectorAll:()=>groups}).map(group=>group.id),['hip_hop_rap','rock_wave','techno'],'Explicit web group identity survives a different first style and preserves legacy behavior');
const config=await fs.readFile(new URL('../web-genres.js',import.meta.url),'utf8');
for(const flags of [{SONIC_SEARCH_IOS_APP:true},{SONIC_SEARCH_APP_STORE_MODE:true},{SONIC_SEARCH_SIMULATION:true}]){
  const context=vm.createContext({...flags,module:{exports:{}},document:new Proxy({},{get(){throw new Error('Passive configuration must not touch DOM');}}),fetch(){throw new Error('Passive configuration must not fetch');}});
  vm.runInContext(config,context);assert.equal(context.SonicWebGenres.groups.length,10);assert.equal(context.module.exports,context.SonicWebGenres);assert.ok(Object.isFrozen(context.SonicWebGenres));
}
const requests=[];
const runtime=vm.createContext({window:{},fetch:async url=>{requests.push(url);return{ok:true,json:async()=>url.includes('manifest')?{styles:{hip_hop:'styles/hip_hop.json'}}:[]};}});
vm.runInContext(await fs.readFile(new URL('../catalog-runtime.js',import.meta.url),'utf8'),runtime);
const app=await fs.readFile(new URL('../app.js',import.meta.url),'utf8');
const cacheVersion=app.match(/const EXTERNAL_DATASET_CACHE_VERSION = "([^"]+)";/)?.[1];
assert.ok(cacheVersion, 'The app must declare its external dataset cache version');
assert.equal(runtime.window.SonicCatalogRuntime.version,cacheVersion);
await runtime.window.SonicCatalogRuntime.loadStyle('hip-hop');
assert.ok(requests.length >= 2 && requests.every(url=>url.endsWith('?v='+cacheVersion)), 'The app and its manifest/shards must use the same cache version');
console.log('Web genre contract passed: legacy180 retained, config49 exact,18groups, exclusive source, atomic snapshots, no new core rows, passive native config, stable group IDs and versioned runtime. No build or provider calls.');
