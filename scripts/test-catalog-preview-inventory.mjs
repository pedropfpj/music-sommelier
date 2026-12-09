import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {snapshotReader,directQueue,hash} from './lib/catalog-preview-audit-snapshot.mjs';
const option=(name,fallback)=>process.argv.find(arg=>arg.startsWith(`--${name}=`))?.slice(name.length+3)||fallback;
const inventoryFile=option('inventory',new URL('../reports/catalog-preview-inventory-20261209.json',import.meta.url));
const httpFile=option('http',new URL('../reports/catalog-preview-http-20261209.json',import.meta.url));
if(process.argv.includes('--help')){
 console.log('Usage: node scripts/test-catalog-preview-inventory.mjs [--inventory=/absolute/evidence.json] [--http=/absolute/evidence.json]. Requires locally generated baseline evidence; raw audit reports are intentionally not versioned. No provider calls.');
 process.exit(0);
}
const sourceSHA='f79c7cfd4f6c9f56bb2e3e04958ef72f3e363db1';
const evidenceRead=async file=>{try{return await readFile(file);}catch(error){if(error.code==='ENOENT')throw new Error(`Local audit evidence is required: ${file}. Generate it with the inventory/HTTP audit tools or pass --inventory and --http; this test does not fetch providers.`);throw error;}};
const inventory=JSON.parse(await evidenceRead(inventoryFile));
const httpBytes=await evidenceRead(httpFile);
const http=JSON.parse(httpBytes),snapshot=snapshotReader(sourceSHA),queue=directQueue(snapshot);
assert.equal(inventory.source.sha,sourceSHA);assert.equal(http.sha,sourceSHA);
assert.equal(inventory.source.fingerprint,snapshot.fingerprint);assert.equal(http.sourceFingerprint,snapshot.fingerprint);
assert.equal(inventory.summary.rows,snapshot.rows.length);assert.equal(inventory.summary.styles,Object.keys(snapshot.manifest.styles).length);
const rows=inventory.recordings.flatMap(recording=>recording.rows);
assert.equal(rows.length,snapshot.rows.length,'Every raw style row belongs to exactly one declared identity group');
assert.equal(new Set(rows.map(row=>row.ref)).size,snapshot.rows.length,'Duplicate raw rows cannot silently disappear or be counted twice');
for(const {style,index,row}of snapshot.rows){const observed=rows.find(r=>r.ref===style+':'+index);assert.ok(observed);assert.equal(observed.style,style);assert.equal(observed.artist,row.artist);assert.equal(observed.title,row.song);}
assert.deepEqual(Object.keys(inventory.styles).sort(),Object.keys(snapshot.manifest.styles).sort());
for(const[style,count]of Object.entries(snapshot.manifest.counts))assert.equal(inventory.styles[style].rowCount,count,style);
assert.equal(Object.keys(http.results).length,queue.length);assert.equal(Object.keys(inventory.directURLs).length,queue.length);
const expectedURLs=new Map(queue.map(item=>[item.key,item]));
let decoded=0,disabled=0,pending=0,retainedFailure=0;
for(const[key,result]of Object.entries(http.results)){
 const expected=expectedURLs.get(key);assert.ok(expected);assert.equal(hash(expected.url),key);
 if(expected.provider==='deezer_cdn'){disabled++;assert.equal(result.httpRequested,false,'Disabled Deezer must never be exercised by this checker');assert.equal(result.providerIntegrationApproved,false);assert.equal(result.rawURLWorking,false);assert.match(result.reason,/provider_integration_disabled/);continue;}
 if(expected.provider==='spotify_preview_cdn'){pending++;assert.equal(result.status,'pending');assert.equal(result.httpRequested,false);continue;}
 assert.equal(expected.provider,'apple_preview_cdn');assert.equal(result.status,'available_http_decoded');decoded++;
 assert.equal(result.url,expected.url);assert.equal(result.httpStatus,200);assert.match(result.contentType,/^audio\//);assert.match(result.sha256,/^[a-f0-9]{64}$/);
 assert.ok(Number(result.bytes)>=128&&result.bytes<=8*1024*1024);assert.equal(result.decode.succeeded,true);
 assert.ok(result.decode.durationSec>=1&&result.decode.durationSec<=95);assert.ok(result.decode.decodedBytes>=44100);
 assert.equal(result.browserPlaybackVerified,false);assert.equal(result.recordingIdentityVerifiedByThisCheck,false);
 if(result.firstPass){retainedFailure++;assert.equal(result.firstPass.status,'failed');assert.match(result.firstPass.reason,/^(duration_outside_1_90_seconds|request_timeout)$/);assert.ok(Date.parse(result.firstPass.checkedAt)<=Date.parse(result.checkedAt));}
}
assert.equal(decoded,1732);assert.equal(disabled,7980);assert.equal(pending,10);assert.equal(retainedFailure,79);
assert.equal(http.enabledDirectChecksComplete,true);assert.equal(http.inventoryClassifiedComplete,true);assert.equal(http.complete,false,'Unapproved Spotify transport remains pending, never silently accepted');
assert.equal(http.config.maxDurationSeconds,95);assert.equal(http.config.requestTimeoutMs,90000);assert.equal(http.config.concurrency,3);
assert.equal(http.transportEvidenceTotals.deezerRequests,0);assert.equal(http.transportEvidenceTotals.spotifyRequests,0);assert.equal(http.transportEvidenceTotals.browserChecks,0);
assert.equal(inventory.verificationPlan.find(phase=>phase.phase==='enabled_direct_HTTP_decode').reportSHA256,hash(httpBytes));
assert.equal(inventory.summary.rowsWithHTTPDecodedPreview,1757);assert.equal(inventory.summary.stylesWithPotentialApprovedRoutes,186);assert.equal(inventory.priorities.stylesWithoutPotentialApprovedRoute.length,18);
for(const row of rows)if(row.status==='available_http_decoded')assert.equal(row.reason,'transport_and_decode_only_browser_and_identity_separate');
assert.ok(inventory.recordings.every(recording=>recording.identityVerifiedByThisInventory===false&&recording.browserPlaybackStatus==='pending_not_tested_by_this_inventory'));
console.log(JSON.stringify({passed:true,scope:'Immutable baseline inventory/provenance/transport receipts only; no browser or upstream identity claim',rows:rows.length,styles:inventory.summary.styles,uniqueURLs:queue.length,AppleDecoded:decoded,DeezerDisabledNoRequests:disabled,SpotifyPendingNoRequests:pending,retainedFirstPassFailures:retainedFailure}));
