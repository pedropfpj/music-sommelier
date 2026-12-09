import assert from 'node:assert/strict';
import {assertStyleCatalogContract,isCompleteStyleSelection} from './style-catalog-contract.mjs';
import {recordingAuditRequestPolicy} from './lib/recording-audit-request-policy.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstat, readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
if (process.argv.includes('--help')) {
  console.log('Usage: node scripts/verify-all-style-audio.mjs ORIGIN [--public] [--no-lookups|--read-only-lookups] [--working-tree] [--plan-only]\nHosted: SONIC_AUDIO_SHA=commit is mandatory; protected previews also require SONIC_AUDIO_DEPLOYMENT and a private SONIC_VERCEL_BYPASS_FILE.\nLocal: --working-tree permits uncommitted loopback assets, verified by SHA-256. --plan-only validates the local source/style/traffic configuration without requests, browser or report writes.\nOptional: SONIC_PLAYWRIGHT_MODULE, SONIC_CHROMIUM_EXECUTABLE, SONIC_AUDIO_ENGINE=chromium|webkit, SONIC_AUDIO_ONLY=style,style, SONIC_AUDIO_REPORT, SONIC_AUDIO_WORKERS, SONIC_AUDIO_CASE_MS, SONIC_AUDIO_ATTEMPTS.\n--no-lookups overrides all opt-ins. SONIC_AUDIO_LOOKUP_LIMIT, SONIC_AUDIO_LOOKUP_POST_LIMIT and SONIC_AUDIO_CASE_LOOKUP_LIMIT accept zero; GET/JSONP metadata shares the finite total budget. Persistent research pauses and disabled Deezer apply before GET handling.\nEvidence requires at least one second of actual, audible playback. Every attempt and the first-pass result are preserved.');
  process.exit(0);
}

// Examples: node scripts/verify-all-style-audio.mjs https://sonicsearch.app --public --read-only-lookups
// Hosted runs require SONIC_AUDIO_SHA; use --working-tree only on loopback.
// SONIC_AUDIO_ONLY filters a diagnostic run. Attempts and source-baseline provenance remain separate.
const checkout = new URL('../', import.meta.url);
const output = new URL('../.vercel/all-style-audio-20261208/', import.meta.url);
const reportPath = process.env.SONIC_AUDIO_REPORT || fileURLToPath(new URL('./audio-acceptance.json', output));
const planOnly = process.argv.includes('--plan-only');
if (!planOnly) await mkdir(path.dirname(reportPath), { recursive: true });
const target = new URL(process.argv[2] || 'http://127.0.0.1:8804');
const origin = target.origin;
const publicSite = process.argv.includes('--public');
const local = target.protocol === 'http:' && ['127.0.0.1','localhost'].includes(target.hostname);
assert.equal(target.href, origin + '/', 'Use an origin without a query, fragment or credentials');
if (publicSite) assert.equal(origin, 'https://sonicsearch.app');
else if (!local) assert.match(origin, /^https:\/\/music-sommelier1-[a-z0-9]{9}-cbklabs\.vercel\.app$/);

const git = (...args) => execFileSync('git',args,{cwd:fileURLToPath(checkout),maxBuffer:12*1024*1024});
const workingTree = process.argv.includes('--working-tree');
assert.ok(!workingTree || local, 'Working-tree assets are permitted only on loopback.');
if (!local) assert.ok(process.env.SONIC_AUDIO_SHA, 'Hosted runs require an explicit SONIC_AUDIO_SHA commit.');
const sha = git('rev-parse','--verify',(process.env.SONIC_AUDIO_SHA || 'HEAD')+'^{commit}').toString().trim();
const expectedFiles = new Map();
const expectedAsset = file => {
  if (!expectedFiles.has(file)) expectedFiles.set(file, workingTree ? readFileSync(new URL(file, checkout)) : git('show',`${sha}:${file}`));
  return expectedFiles.get(file);
};
const source = expectedAsset('app.js').toString();
const build = source.match(/\bconst SONIC_APP_BUILD_ID\s*=\s*"([^"]+)";/)?.[1];
assert.ok(build, 'Identify the expected build in app.js at that commit.');
const deployment = process.env.SONIC_AUDIO_DEPLOYMENT || null;
const mode=local?'local':publicSite?'production':'preview';
function playbackLookupOptIn(args, env) {
  return !args.includes('--no-lookups') && (args.includes('--read-only-lookups') || env.SONIC_AUDIO_MUSIC_LOOKUPS === 'true');
}
function auditLookupLimit(value, fallback, maximum) {
  if (value === undefined || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  assert.ok(Number.isSafeInteger(parsed) && parsed >= 0, 'Lookup budgets must be nonnegative integers');
  return Math.min(maximum, parsed);
}
const allowLookups = playbackLookupOptIn(process.argv, process.env);
const lookupPaths = new Set(['spotify-search','youtube-search','soundcloud-search','track-metadata']);
const minimumPlayedSeconds = Math.min(10, Math.max(1, Number(process.env.SONIC_AUDIO_MIN_SECONDS) || 1));
const lookupPostLimit = allowLookups ? auditLookupLimit(process.env.SONIC_AUDIO_LOOKUP_POST_LIMIT, 2000, 5000) : 0;
const lookupRequestLimit = allowLookups ? auditLookupLimit(process.env.SONIC_AUDIO_LOOKUP_LIMIT, lookupPostLimit, 5000) : 0;
const perCaseLookupLimit = allowLookups ? auditLookupLimit(process.env.SONIC_AUDIO_CASE_LOOKUP_LIMIT, 24, 100) : 0;
const disabledProviders = ['deezer']; // Explicit owner decision; never enable a provider for QA.
const researchPolicy = {}, researchPolicyEvidence = [];
for (const provider of ['itunes', 'apple_music']) {
  const file = `.vercel/genre-depth-audit-20261209/provider-research/${provider}.json`;
  const bytes = await readFile(new URL(file, checkout)).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (bytes) {
    researchPolicy[provider] = JSON.parse(bytes);
    researchPolicyEvidence.push({provider,file,sha256:createHash('sha256').update(bytes).digest('hex'),paused:researchPolicy[provider].paused === true});
  }
}
let lookupPosts = 0, lookupRequests = 0, nextPageId = 0;
const lookupCaseCounts = new Map();
const pausedLookupEndpoints = new Map();
for(const endpoint of (process.env.SONIC_AUDIO_PAUSE_LOOKUPS||'').split(',').filter(Boolean)) {
  assert.ok(lookupPaths.has(endpoint),'Only declared public lookup routes may be paused.');
  pausedLookupEndpoints.set(endpoint,Infinity);
}
const harnessDependencies = ['scripts/style-catalog-contract.mjs','scripts/lib/recording-audit-request-policy.mjs'];
const harnessDependencyHashes = Object.fromEntries(harnessDependencies.map(file => [file,createHash('sha256').update(readFileSync(new URL(file, checkout))).digest('hex')]));
const requestPolicy = {version:3,scope:'Current run only; historical evidence retains its original traffic limitations.',disabledProviders,researchPolicyEvidence,
  allowLookups,lookupRequestLimit,lookupPostLimit,perCaseLookupLimit,configuredLookupPauses:[...pausedLookupEndpoints.keys()],metadataGETAndPOSTControlled:true};
requestPolicy.identityHash = createHash('sha256').update(JSON.stringify(requestPolicy)).digest('hex');
const report = {schemaVersion:2,passed:false,complete:false,mode,origin,sha,deployment,build,startedAt:new Date().toISOString(),
  sourceMode:workingTree?'working-tree':'git-commit',minimumPlayedSeconds,
  harnessHash:createHash('sha256').update(Buffer.concat([readFileSync(fileURLToPath(import.meta.url)),...harnessDependencies.map(file=>readFileSync(new URL(file,checkout)))])).digest('hex'),
  harnessDependencyHashes,requestPolicy,
  sourceHashes:{},assetUrls:{},catalogSourceHashes:{},catalogReadsInterrupted:{},assetErrors:[],expectedStyles:[],results:[],failures:[],firstPass:null,languages:{},pageErrors:[],
  allowedPlaybackPosts:allowLookups?[...lookupPaths]:[],lookupResponses:{},lookupErrors:{},resumedProofs:0,
  lookupRateLimits:[],configuredLookupPauses:[...pausedLookupEndpoints.keys()],
  readOnlyLookups:allowLookups,lookupRequestLimit,lookupPostLimit,perCaseLookupLimit,lookupRequests:0,lookupPosts:0,blockedRequests:{},blockedRequestsByStyle:{},lookupByStyle:{},
  externalPlayerTransport:'Anonymous third-party widget transport is preserved; app/account/Supabase writes are blocked.'};
const pendingResponseDiagnostics=new Set();
const lookupRequestContext = new WeakMap();
const baselinePath=process.env.SONIC_AUDIO_BASELINE_REPORT || null;
if (baselinePath && !planOnly) {
  assert.notEqual(path.resolve(baselinePath),path.resolve(reportPath),'Never overwrite the source baseline report.');
  const bytes=await readFile(baselinePath), baseline=JSON.parse(bytes);
  assert.equal(baseline.sha,sha,'The diagnostic baseline must identify the same commit.');
  assert.equal(baseline.origin,origin,'The diagnostic baseline must identify the same origin.');
  report.sourceBaseline={path:path.relative(fileURLToPath(checkout),path.resolve(baselinePath)),hash:createHash('sha256').update(bytes).digest('hex'),progress:baseline.progress,minimumPlayedSeconds:baseline.minimumPlayedSeconds??0.25};
}

let bypass = '';
if (!planOnly && !local && !publicSite) {
  const credentials = process.env.SONIC_VERCEL_BYPASS_FILE ||
    fileURLToPath(new URL('.vercel/staging-qa-protection.env', checkout));
  const meta = await lstat(credentials);
  assert.ok(meta.isFile() && !(meta.mode & 0o077), 'Expected a private Vercel protection file');
  bypass = parseEnv(await readFile(credentials,'utf8')).VERCEL_AUTOMATION_BYPASS_SECRET;
  assert.ok(bypass && /^\S+$/.test(bypass), 'Expected an existing Vercel protection bypass');
}

const clean = value => (bypass ? String(value).replaceAll(bypass,'[redacted]') : String(value)).slice(0,4200);
const digest = value => createHash('sha256').update(value).digest('hex');

async function verifyAssets({ final = false } = {}) {
  if (bypass) {
    const anonymous = await fetch(origin + '/', { redirect:'manual',signal:AbortSignal.timeout(15000) });
    assert.ok([302,303,307,308,401,403].includes(anonymous.status),'Expected a protected Preview');
    await anonymous.body?.cancel();
  }
  const html=expectedAsset('index.html').toString();
  for (const file of ['index.html','app.min.js','styles.min.css','catalog-runtime.min.js','discovery-experience.js','discovery-experience.css','web-genres.js','web-style-picker.js','data/runtime-catalog-v1/manifest.json']) {
    const assetRef=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match=>match[1]).find(value=>value.split('?')[0]===file);
    const asset = new URL(file==='index.html' ? '/' : assetRef || '/'+file+'?v='+build,origin);
    const response = await fetch(asset, {
      headers:bypass ? {'x-vercel-protection-bypass':bypass} : {},
      redirect:'manual',signal:AbortSignal.timeout(15000)
    });
    assert.equal(response.status,200,'Served ' + file);
    const observed = digest(Buffer.from(await response.arrayBuffer()));
    assert.equal(observed,digest(expectedAsset(file)),'Deployed bytes for ' + file);
    if (final) {
      assert.equal(observed,report.sourceHashes[file],'Assets must remain unchanged throughout the run: '+file);
      (report.endSourceHashes ??= {})[file] = observed;
    } else {
      report.sourceHashes[file] = observed;
      report.assetUrls[file] = asset.href;
    }
  }
  if(final) {
    report.endCatalogSourceHashes={};
    for(const [file,initialHash] of Object.entries(report.catalogSourceHashes)) {
      const response=await fetch(new URL('/'+file,origin),{
        headers:bypass?{'x-vercel-protection-bypass':bypass}:{},
        redirect:'manual',signal:AbortSignal.timeout(15000)
      });
      assert.equal(response.status,200,'Final catalog source '+file);
      const observed=digest(Buffer.from(await response.arrayBuffer()));
      assert.equal(observed,digest(expectedAsset(file)),'Final catalog bytes for '+file);
      assert.equal(observed,initialHash,'Catalog source must remain unchanged throughout the run: '+file);
      report.endCatalogSourceHashes[file]=observed;
    }
  }
}

function appLookupEndpoint(url) {
  if(url.origin!==origin) return '';
  const direct=url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1];
  if(lookupPaths.has(direct)) return direct;
  return url.pathname==='/api/music' && lookupPaths.has(url.searchParams.get('route')) ? url.searchParams.get('route') : '';
}
function previewLookup(url) {
  if(!allowLookups||!appLookupEndpoint(url)) return '';
  const direct=url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1];
  if(lookupPaths.has(direct)&&!url.search) return direct;
  if(url.pathname==='/api/music'&&Array.from(url.searchParams.keys()).length===1) {
    const route=url.searchParams.get('route');
    if(lookupPaths.has(route)) return route;
  }
  return '';
}

async function prepareBrowser(context) {
  if (bypass) {
    const cookie = await context.request.get(origin + '/',{
      failOnStatusCode:false,maxRedirects:0,
      headers:{'x-vercel-protection-bypass':bypass,'x-vercel-set-bypass-cookie':'true'}
    });
    assert.ok([200,302,303,307,308].includes(cookie.status()),'Vercel preview bypass bootstrap failed');
    await cookie.dispose();
    const visible = await context.request.get(origin + '/app.min.js',{failOnStatusCode:false,maxRedirects:0});
    assert.equal(visible.status(),200,'Protected browser context lacks the Vercel session cookie');
    await visible.dispose();
  }
  await context.route('**/*', route => {
    const request=route.request();
    const url=new URL(request.url());
    const blocked = reason => {
      const key=`${reason}:${url.origin}${url.pathname}`;
      report.blockedRequests[key]=(report.blockedRequests[key]||0)+1;
      let page; try { page=request.frame().page(); } catch {}
      const style=page?.__qaStyle||'guest-entry';
      const perStyle=report.blockedRequestsByStyle[style] ??= {};
      perStyle[reason]=(perStyle[reason]||0)+1;
      return route.abort('blockedbyclient');
    };
    const policy=recordingAuditRequestPolicy({url:url.href,method:request.method(),resourceType:request.resourceType(),origin,allowLookups,disabledProviders,researchPaused:researchPolicy});
    if(policy?.blocked) return blocked(policy.reason);
    const endpoint=appLookupEndpoint(url);
    const appleMetadata=['itunes.apple.com','api.music.apple.com'].includes(url.hostname);
    if(endpoint||appleMetadata) {
      if(!allowLookups) return blocked('dynamic_metadata_lookup_disabled');
      const metadataKey=endpoint||`apple_metadata:${url.hostname}`;
      const pausedUntil=pausedLookupEndpoints.get(metadataKey);
      if(pausedUntil && pausedUntil>Date.now()) return blocked('lookup_rate_limit_pause');
      if(pausedUntil) pausedLookupEndpoints.delete(metadataKey);
      if(endpoint) {
        if(request.method()!=='POST'||!previewLookup(url)) return blocked('lookup_method_not_allowed');
        const body=request.postData()||'';
        let payload; try { payload=JSON.parse(body); } catch { return blocked('invalid_lookup_json'); }
        if(!/^application\/json\b/i.test(request.headers()['content-type']||'') || Buffer.byteLength(body)>32768 || !payload || typeof payload!=='object' || Array.isArray(payload)) return blocked('invalid_lookup_json');
      }
      let page; try { page=request.frame().page(); } catch {}
      const caseKey=`${page?.__qaPageId||0}:${page?.__qaStyle||'guest-entry'}`;
      const used=lookupCaseCounts.get(caseKey)||0;
      if(lookupRequests>=lookupRequestLimit || used>=perCaseLookupLimit || (request.method()==='POST'&&lookupPosts>=lookupPostLimit)) return blocked('lookup_budget_exhausted');
      lookupCaseCounts.set(caseKey,used+1); lookupRequests+=1; report.lookupRequests=lookupRequests;
      if(request.method()==='POST') {lookupPosts+=1; report.lookupPosts=lookupPosts;}
      lookupRequestContext.set(request,{style:page?.__qaStyle||'guest-entry',endpoint:metadataKey});
      return route.continue();
    }
    if (/(^|\.)(?:google-analytics\.com|analytics\.google\.com)$/.test(url.hostname)) return blocked('analytics');
    if(['GET','HEAD','OPTIONS'].includes(request.method())) return route.continue();
    if (url.origin===origin||/(^|\.)(?:sonicsearch\.app|cbklabs\.vercel\.app|supabase\.co)$/.test(url.hostname)) return blocked('app_or_account_write');
    // Preserve anonymous provider transport (for example YouTube's player POST).
    // The browser context has no real user session and no account action is clicked.
    return route.continue();
  });
}

async function enterAsGuest(page, language) {
  const response = await page.goto(origin + (language==='pt' ? '/' : '/?lang='+language),{
    waitUntil:'domcontentloaded',timeout:40000
  });
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin,origin);
  for (const [file,asset] of Object.entries(report.assetUrls)) {
    if(file.endsWith('.json') || file==='index.html') continue;
    const selector = file.endsWith('.js') ? 'script[src]' : 'link[rel="stylesheet"][href]';
    const usesVersionedAsset = await page.locator(selector).evaluateAll((nodes,url)=>nodes.some(node=>(node.src||node.href)===url),asset);
    assert.ok(usesVersionedAsset,'Served HTML must load the verified, versioned asset '+file);
  }
  await page.waitForFunction(exact => window.__sonicAppBuild===exact,build);
  const start = [
    '#privacyEssentialBtn',`#languageScreen [data-lang="${language}"]`,'#authGuestBtn',
    '#usageGuideContinueBtn','#startBtn','#tasteCalibrationSkipBtn','#appContent:not(.hidden) #appTabBar'
  ];
  for (let step = 0; step < 14; step += 1) {
    const candidate = await page.waitForFunction(selectors => selectors.find(selector => {
      const node = document.querySelector(selector);
      return node?.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden';
    }),start,{timeout:25000}).then(handle=>handle.jsonValue());
    if (candidate === start.at(-1)) {
      await page.waitForFunction(()=>['guest','visitor'].includes(currentAuthUser?.mode) && !socialState.session?.user?.id);
      assert.equal(await page.locator('html').getAttribute('lang'),language==='pt'?'pt-BR':language);
      if (await page.evaluate(()=>currentActiveAppTabName()!=='discover')) {
        await page.locator('#appTabBar [data-primary-app-tab][data-app-tab-target="discover"]').click();
      }
      return;
    }
    if (await page.locator(candidate).isVisible()) await page.locator(candidate).click({timeout:8000});
  }
  throw new Error('The normal web guest entry did not reach Discover.');
}

const chromiumOptions={headless:true,...(process.env.SONIC_CHROMIUM_EXECUTABLE?{executablePath:process.env.SONIC_CHROMIUM_EXECUTABLE}:{}),
  args:['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']};
const webkitRun=process.env.SONIC_AUDIO_ENGINE==='webkit';
const languageChecks={pt:['rock psicodelico','psychedelic_rock','Rock psicodélico'],en:['post punk','post_punk','Post-punk'],es:['rock clasico','classic_rock','Rock clásico']};
const contextRate=Math.min(10,Math.max(1,Number(process.env.SONIC_AUDIO_WORKERS)||1));
const batchSize=Math.min(16,Math.max(1,Number(process.env.SONIC_AUDIO_BATCH)||1));
const timeout=Math.min(90000,Math.max(10000,Number(process.env.SONIC_AUDIO_CASE_MS)||40000));
const maxAttempts=Math.min(4,Math.max(1,Number(process.env.SONIC_AUDIO_ATTEMPTS)||1));
const styleSelection=process.env.SONIC_AUDIO_ONLY?.split(',').filter(Boolean) || null;
const groupRoot='#discoverStyleBrowse';
const buttonRoot=':is(#discoverStyleShortcuts,#discoverRockShortcuts)';
const catalogManifest=JSON.parse(expectedAsset('data/runtime-catalog-v1/manifest.json'));
const manifestStyles=Object.keys(catalogManifest.styles).sort();
if(planOnly) {
  assertStyleCatalogContract(manifestStyles);
  const styles=styleSelection||manifestStyles;
  assert.equal(new Set(styles).size,styles.length,'No duplicate style filters');
  assert.ok(styles.every(style=>manifestStyles.includes(style)),'Selected styles must exist in the committed catalog');
  console.log(JSON.stringify({planOnly:true,browserRun:false,requestsSent:false,origin,sha,build,sourceMode:report.sourceMode,engine:webkitRun?'webkit':'chromium',
    expectedStyles:styles,plannedCases:styles.length,minimumPlayedSeconds,harnessHash:report.harnessHash,harnessDependencyHashes,requestPolicy,
    localSourceHashes:Object.fromEntries([...expectedFiles].map(([file,bytes])=>[file,digest(bytes)])),servedBytesVerified:false},null,2));
  process.exit(0);
}
let writes=Promise.resolve();

function saveReport() {
  const first=report.results.map(result=>result.attempts?.[0]||result);
  report.firstPass={observed:first.length,played:first.filter(result=>result.status==='played').length,failures:first.filter(result=>result.status!=='played').map(result=>({style:result.style,reason:result.reason}))};
  const body=JSON.stringify(report,null,2)+'\n';
  const path=String(reportPath);
  writes=writes.then(async()=>{
    const temp=`${path}.next`;
    await writeFile(temp,body,{mode:0o600});
    await rename(temp,path);
  });
  return writes;
}

async function newPage(browser, language='pt') {
  const context=await browser.newContext({...device,locale:language==='pt'?'pt-BR':language,reducedMotion:'reduce',serviceWorkers:'block'});
  await context.addInitScript(()=>{
    try {localStorage.setItem('sonic_search:privacy:analytics:v1','no');} catch {}
    const observed=new Set();
    let original=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(...args){
      observed.add(this);
      if (observed.size>40) observed.delete(observed.values().next().value);
      return Reflect.apply(original,this,args);
    };
    Object.defineProperty(window,'__sonicAudioObserved',{value:()=>[...new Set([...observed,...document.querySelectorAll('audio,video')])].map(media=>{
      let playedSeconds=0;
      for(let index=0;index<media.played.length;index+=1) playedSeconds+=media.played.end(index)-media.played.start(index);
      return {playedSeconds,time:media.currentTime,paused:media.paused,src:media.currentSrc||media.src||'',tag:media.localName,connected:media.isConnected,
        duration:media.duration,muted:media.muted,volume:media.volume,ready:media.readyState,error:media.error?.code||null};
    })});
  });
  try {
    await prepareBrowser(context);
    const page=await context.newPage();
    page.__qaPageId=++nextPageId;
    page.setDefaultTimeout(14000);
    page.on('response',response=>{
      const url=new URL(response.url());
      if(url.origin!==origin || !url.pathname.startsWith('/data/') || !url.pathname.endsWith('.json') || response.status()!==200) return;
      let file; try {file=decodeURIComponent(url.pathname.slice(1));} catch {return;}
      if(file.split('/').some(part=>part==='.'||part==='..') || report.catalogSourceHashes[file]) return;
      const observed=response.body().then(bytes=>{
        const actual=digest(bytes), expected=digest(expectedAsset(file));
        if(actual!==expected) report.assetErrors.push({file,reason:'catalog_bytes_mismatch',actual,expected});
        else report.catalogSourceHashes[file]=actual;
      }).catch(error=>{
        if (/closed|cancelled|canceled|no resource with given identifier|no data found for resource/i.test(error.message)) {
          report.catalogReadsInterrupted[file]=(report.catalogReadsInterrupted[file]||0)+1;
        } else report.assetErrors.push({file,reason:'catalog_integrity_check_failed',message:clean(error.message)});
      });
      pendingResponseDiagnostics.add(observed);
      void observed.finally(()=>pendingResponseDiagnostics.delete(observed));
    });
    page.on('response',response=>{
      const requestScope=lookupRequestContext.get(response.request());
      if(!requestScope) return;
      const endpoint=requestScope.endpoint;
      const code=String(response.status());
      const counts=report.lookupResponses[endpoint]??={};
      counts[code]=(counts[code]||0)+1;
      const scope=requestScope.style||page.__qaStyle||'guest-entry';
      const perStyle=report.lookupByStyle[scope] ??= {};
      const key=endpoint+':'+code; perStyle[key]=(perStyle[key]||0)+1;
      if(response.status()===429) {
        const retryAfter=String(response.headers()['retry-after']||'').slice(0,100);
        const seconds=/^\d+$/.test(retryAfter)?Number(retryAfter):null;
        const date=seconds===null?Date.parse(retryAfter):Date.now()+seconds*1000;
        const resumeAt=Number.isFinite(date)&&date>Date.now()?date:Infinity;
        pausedLookupEndpoints.set(endpoint,resumeAt);
        report.lookupRateLimits.push({endpoint,style:scope,at:new Date().toISOString(),retryAfter:retryAfter||null,resumeAt:Number.isFinite(resumeAt)?new Date(resumeAt).toISOString():null});
      }
      if(response.status()<400) return;
      const observed=response.json().then(payload=>{
        if(typeof payload?.error!=='string'||!/^[a-z0-9_-]{1,100}$/i.test(payload.error)) return;
        const errors=report.lookupErrors[endpoint]??={};
        errors[payload.error]=(errors[payload.error]||0)+1;
      }).catch(()=>{});
      pendingResponseDiagnostics.add(observed);
      void observed.finally(()=>pendingResponseDiagnostics.delete(observed));
    });
    page.on('pageerror',error=>report.pageErrors.push({worker:page.__qaWorker||null,style:page.__qaStyle||null,message:clean(error.message)}));
    await enterAsGuest(page,language);
    await page.evaluate(()=>{
      const filters=document.querySelector('.preference-panel[data-app-tab="filters"]');
      window.__qaEverOpenedFilters=filters.classList.contains('active');
      new MutationObserver(records=>{
        if(filters.classList.contains('active')||records.some(record=>String(record.oldValue).split(/\s+/).includes('active'))) window.__qaEverOpenedFilters=true;
      }).observe(filters,{attributes:true,attributeOldValue:true,attributeFilter:['class']});
    });
    return {context,page};
  } catch(error) {
    await context.close();
    throw error;
  }
}

async function getPlan(page) {
  return page.evaluate(()=>{
    const root='#discoverStyleBrowse';
    const out=[...document.querySelectorAll('#discoverRockShortcuts button[data-style],#discoverStyleShortcuts button[data-style]')].map(button=>({
      style:button.dataset.style,label:button.textContent.trim(),group:button.closest('details[data-style-group]')?.dataset.styleGroup||null,
      area:button.closest('#discoverRockShortcuts')?'rock':button.closest(root)?'grouped':'featured'
    }));
    const selector=[...document.querySelector('#style').options].map(option=>option.value).filter(Boolean).sort();
    return {out,selector};
  });
}

async function verifyLanguage(browser,language) {
  const {context,page}=await newPage(browser,language);
  try {
    const [query,style,label]=languageChecks[language];
    await page.locator('#discoverGenreSearch').fill(query);
    const result=page.locator(`#discoverGenreResults button[data-discover-style="${style}"]`);
    await result.waitFor({state:'visible'});
    assert.equal((await result.textContent()).trim(),label);
    assert.equal(await page.evaluate(()=>currentActiveAppTabName()),'discover');
    report.languages[language]={query,style,label,activeTab:'discover',found:true,passed:true};
  } finally {await context.close();}
}

async function activate(locator, time=7000) {
  if (webkitRun) await locator.tap({timeout:time});
  else await locator.click({timeout:time});
}

async function clickStyle(page,entry) {
  if(entry.group) {
    const top=page.locator(groupRoot);
    if(!await top.evaluate(node=>node.open)) await activate(top.locator(':scope > summary'));
    const group=top.locator(`details[data-style-group="${entry.group}"]`);
    if(!await group.evaluate(node=>node.open)) await activate(group.locator(':scope > summary'));
  }
  const button=page.locator(`${buttonRoot} button[data-style="${entry.style}"]`);
  await button.waitFor({state:'visible'});
  await page.waitForFunction(style=>{
    const b=document.querySelector(`#discoverStyleShortcuts button[data-style="${style}"],#discoverRockShortcuts button[data-style="${style}"]`);
    return b && b.getAttribute('aria-disabled')!=='true' && !discoveryActionBusy();
  },entry.style,{timeout:14000});
  const before=await page.evaluate(()=>({track:recommendationTrackKey(currentRecommendation),owned:ownedTrackPreviewSource(currentRecommendation,trackPreview)}));
  try {await activate(button,10000);}
  catch (error) {
    if (await page.evaluate(()=>styleEl.value)!==entry.style) throw error;
  }
  return before;
}

function routeNames() {return ['bandcamp','soundcloud','youtube'];}
const toggleNames={bandcamp:'bandcampPreviewToggleBtn',soundcloud:'soundcloudPreviewToggleBtn',youtube:'youtubePreviewToggleBtn'};

async function snapshot(page) {
  return page.evaluate(()=>{
    const track=currentRecommendation;
    const media=trackPreview;
    const info=track?catalogTrackMetadata(track):{};
    const review=track?reviewedCatalogRecording(track):null;
    const apple=track?reviewedExactAppleProof(track):null;
    let playedSeconds=0;
    for(let index=0;index<media.played.length;index+=1) playedSeconds+=media.played.end(index)-media.played.start(index);
    const owned=ownedTrackPreviewSource(track,media);
    const providerId=track?String(track.deezerTrackId||info?.deezer_track_id||''):'';
    let nativeProviderId=null;
    if (providerId&&owned) {
      try {
        const preview=new URL(owned);
        if ((preview.pathname.endsWith('/api/deezer-preview')&&preview.searchParams.get('id')===providerId)||/(^|\.)dzcdn\.net$/.test(preview.hostname)) nativeProviderId=`deezer:${providerId}`;
      } catch {}
    }
    const native={source:media.currentSrc,owned,declared:media.getAttribute('src'),playedSeconds,
      paused:media.paused,ready:media.readyState,duration:media.duration,muted:media.muted,volume:media.volume,mediaError:media.error?.code||null,
      fallback:Boolean(track?.artistPreviewFallback),trackBound:trackPreviewElementMatchesTrack(track),providerId:nativeProviderId};
    const expected={
      bandcamp:track && trackHasDirectBandcampTrack(track)?buildBandcampEmbedUrl(track):'',
      soundcloud:track && trackHasDirectSoundCloudTrack(track)?buildSoundCloudEmbedUrl(track,{autoplay:false}):'',
      youtube:track && trackHasDirectYouTubeVideo(track)?buildYouTubeEmbedUrl(track,{autoplay:false,attempt:0}):''
    };
    const frames=Object.fromEntries(['bandcamp','soundcloud','youtube'].map(provider=>{
      const elem=document.getElementById(`${provider}PreviewFrame`);
      return [provider,{frameUrl:elem?.getAttribute('src')||'',visible:Boolean(elem?.getBoundingClientRect().height)}];
    }));
    const eligible=track?isTrackEligibleForRecommendation(track):false;
    const artwork=document.getElementById('topSwipeImage');
    const cover={src:artwork?.getAttribute('src')||'',currentSrc:artwork?.currentSrc||'',naturalWidth:artwork?.naturalWidth||0,naturalHeight:artwork?.naturalHeight||0,complete:Boolean(artwork?.complete),hidden:!artwork||artwork.hidden||!artwork.getBoundingClientRect().height,artworkKind:topSwipeCard?.classList.contains('has-cover-image')?'cover':topSwipeCard?.classList.contains('has-artist-image')?'artist':'fallback',catalogCover:info?.cover_art_url||''};
    return {actualStyle:track?.style||'',selectedStyle:styleEl.value,artist:track?.artist||'',title:track?.song||'',
      recommendationKey:recommendationTrackKey(track),recordingId:info?.recording_id||review?.recordingId||apple?.appleTrackId||trackAppleRecordingId(track)||null,
      activeTab:currentActiveAppTabName(),filtersActivated:window.__qaEverOpenedFilters,busy:discoveryActionBusy(),
      recovery:Boolean(recommendationRecoveryState),feedback:feedbackMessage?.textContent||'',error:media.error?.message||null,
      cover,trackEligible:eligible,route:track?renderedPreviewHasPlaybackRoute(track):false,native,frames,expected,
      recordingUrl:review?.recordingUrl||apple?.recordingUrl||info?.source_url||'',catalogSource:track?.source||null};
  });
}

function providerEvidence(provider,value) {
  try {
    const url=new URL(value);
    if(url.protocol!=='https:' || url.username || url.password) return null;
    if (provider==='bandcamp'&&/(^|\.)bandcamp\.com$/.test(url.hostname)) return url.pathname.match(/(?:^|\/)track=(\d+)(?:\/|$)/)?.[1]||null;
    if (provider==='soundcloud'&&url.hostname==='w.soundcloud.com') {
      const source=new URL(url.searchParams.get('url')||'');
      if(source.protocol!=='https:' || source.username || source.password) return null;
      if(source.hostname==='api.soundcloud.com' && /^\/tracks\/\d+$/.test(source.pathname)) return source.href;
      if(source.hostname==='soundcloud.com' && /^\/[^/]+\/[^/]+\/?$/.test(source.pathname)) return source.href;
      return null;
    }
    if (provider==='youtube'&&/(^|\.)(?:youtube(?:-nocookie)?\.com)$/.test(url.hostname)) return url.pathname.match(/^\/embed\/([\w-]{11})$/)?.[1]||null;
  } catch {return null;}
  return null;
}

function bandcampStreamId(value) {
  try {
    const url=new URL(value);
    if(url.protocol==='https:' && !url.username && !url.password && /(^|\.)bcbits\.com$/.test(url.hostname)) {
      return url.pathname.match(/\/(?:mp3-\d+|aac-\d+)\/(\d+)(?:\/|$)/)?.[1]||null;
    }
  } catch {}
  return null;
}

async function getFrame(page,provider,expectedId) {
  const element=await page.locator(`#${provider}PreviewFrame`).elementHandle({timeout:2000}).catch(()=>null);
  try {
    const frame=await element?.contentFrame();
    if (frame && providerEvidence(provider,frame.url())===expectedId) return frame;
  } finally {await element?.dispose().catch(()=>{});}
  return null;
}

async function tryPlaybackControl(locator) {
  if (await locator.first().isVisible().catch(()=>false) && await locator.first().isEnabled().catch(()=>false)) {
    await activate(locator.first(),1800).catch(()=>{});
    return true;
  }
  return false;
}

async function playEmbedded(frame,provider) {
  // Provider play controls can be toggles: do not pause audio while it is
  // accumulating the required evidence window.
  if(await frame.evaluate(()=>Boolean(window.__sonicAudioObserved?.().some(media=>media.src&&!media.paused&&media.ready>=2))).catch(()=>false)) return false;
  const patterns={
    bandcamp:['#big_play_button','#play.embeddedplaybutton','.playbutton','.play-button','button[aria-label*="Play" i]','a[title*="Play" i]','.play'],
    soundcloud:['.playButton','button[title="Play"]','button[aria-label="Play"]','.sc-button-play'],
    youtube:['.ytp-large-play-button','button[title="Play (k)"]','button[aria-label="Play"]']
  };
  for (const selector of patterns[provider]) if (await tryPlaybackControl(frame.locator(selector))) return true;
  return tryPlaybackControl(frame.getByRole('button',{name:/^play(?:\b|$)/i}));
}

async function sampleFrame(frame) {
  return frame.evaluate(()=>({
    media:window.__sonicAudioObserved?.()||[],
    stream:[...performance.getEntriesByType('resource')].reverse().find(item=>/^https:\/\/[^/]*(?:googlevideo\.com|sndcdn\.com|bcbits\.com)\//.test(item.name)&&
      /(?:audio|videoplayback|stream|m4a|mp3|aac|hls|progressive|\.ts(?:[?#]|$))/i.test(item.name))?.name||'',
    controls:[...document.querySelectorAll('button,[role=button],.playbutton')].slice(0,12).map(node=>[node.textContent.trim().slice(0,35),node.getAttribute('aria-label'),node.className.toString().slice(0,70)]),
    title:document.title,body:document.body?.innerText.trim().slice(0,240)||'',
    youtubeVideoId:document.getElementById('movie_player')?.getVideoData?.()?.video_id||null,
    youtubeAdvertisement:Boolean(document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting'))
  })).catch(()=>({media:[],stream:'',controls:[],title:'',body:''}));
}

async function soundcloudSnapshot(page,expectedUrl) {
  return page.evaluate(async target=>{
    if(!window.SC?.Widget) return null;
    const widget=getSoundCloudWidgetController();
    if(!widget) return null;
    const ask=method=>new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),700);
      try {widget[method](value=>{clearTimeout(timer);resolve(value);});} catch {clearTimeout(timer);resolve(null);}
    });
    const [info,paused,ms,volume]=await Promise.all([ask('getCurrentSound'),ask('isPaused'),ask('getPosition'),ask('getVolume')]);
    if (!info || Number(ms)<0 || paused!==false || !(Number(volume)>0)) return null;
    const normalize=value=>{
      try {
        const url=new URL(value);
        const host=url.hostname==='m.soundcloud.com'?'soundcloud.com':url.hostname;
        return `https://${host}${url.pathname.replace(/\/$/,'')}`;
      } catch {return ''; }
    };
    const ids=[info.permalink_url,info.uri,`https://api.soundcloud.com/tracks/${info.id}`].map(normalize);
    if(!ids.includes(normalize(target))) return null;
    return {ms,id:String(info.id),volume:Number(volume),source:info.stream_url||info.permalink_url||target};
  },expectedUrl).catch(()=>null);
}

async function playNativeControl(page) {
  const playback=await page.evaluate(()=>({paused:trackPreview.paused,state:document.getElementById('previewPlayBtn')?.dataset.playbackState}));
  if(!playback.paused||['loading','playing'].includes(playback.state)) return null;
  if(await tryPlaybackControl(page.locator('#previewPlayBtn:not([disabled])[data-playback-state="ready"],#previewPlayBtn:not([disabled])[data-playback-state="retry"]'))) return 'native-play';
  const media=page.locator('#trackPreview[controls]');
  if (!await media.isVisible().catch(()=>false)||!await media.evaluate(node=>node.paused)) return null;
  const box=await media.boundingBox();
  if (!box||box.width<90||box.height<15) return null;
  const position={x:Math.min(21,box.width/4),y:box.height/2};
  try {
    if (webkitRun) await media.tap({position,timeout:2500});
    else await media.click({position,timeout:2500});
    return 'native-audio-control';
  } catch {return null;}
}

function summarize(entry,state,playback=null) {
  return {style:entry.style,label:entry.label,group:entry.group,area:entry.area,actualStyle:state?.actualStyle||'',selectedStyle:state?.selectedStyle||'',
    artist:state?.artist||'',title:state?.title||'',recordingId:String(state?.recordingId||playback?.providerRecordingId||
      (playback?.source?`owned-preview-asset:${digest(playback.source)}`:''))||null,
    recordingUrl:state?.recordingUrl||'',catalogSource:state?.catalogSource||null,provider:playback?.provider||null,source:playback?.source||null,
    cover:state?.cover||null,playback,playedSeconds:playback?.playedSeconds??0,activeTab:state?.activeTab||'',filtersActivated:Boolean(state?.filtersActivated),trackEligible:Boolean(state?.trackEligible)};
}

async function runStyle(page,entry) {
  const started=Date.now();
  page.__qaStyle=entry.style;
  let state;
  let lastExact=null;
  let clock=started;
  let sawExpected=false;
  const embedDiagnostics={};
  const interactions=[];
  const observations=[];
  const framesTouched=new Map();
  try {
    const before=await clickStyle(page,entry);
    clock=Date.now();
    while(Date.now()-clock<timeout) {
      state=await snapshot(page);
      const observation={elapsedMs:Date.now()-started,actualStyle:state.actualStyle,selectedStyle:state.selectedStyle,recommendationKey:state.recommendationKey,artist:state.artist,title:state.title,busy:state.busy,recovery:state.recovery,route:state.route,nativeSource:state.native.owned};
      const signature=value=>JSON.stringify({...value,elapsedMs:0});
      if(observations.length<40 && (!observations.length||signature(observations.at(-1))!==signature(observation))) observations.push(observation);
      if(state.activeTab!=='discover'||state.filtersActivated) return {...summarize(entry,state),status:'failed',reason:'left_discover_surface',interactions,observations};
      const exact=state.selectedStyle===entry.style&&state.actualStyle===entry.style&&state.recommendationKey!==before.track&&state.trackEligible;
      if(exact) {
        sawExpected=true;
        lastExact=state;
        const media=state.native;
        if(media.trackBound && media.source && media.owned===media.source && !media.fallback && media.playedSeconds>=minimumPlayedSeconds && !media.muted && media.volume>0) {
          const provider=new URL(media.source).hostname;
          return {...summarize(entry,state,{mode:'native-played-ranges',playedSeconds:media.playedSeconds,source:media.source,provider,providerRecordingId:media.providerId,exact:true,frameUrl:null}),status:'played',reason:null,interactions,observations};
        }
        for(const provider of routeNames()) {
          const expectedId=providerEvidence(provider,state.expected[provider]);
          if (!expectedId) continue;
          const displayed=state.frames[provider];
          const visibleExact=displayed.visible&&providerEvidence(provider,displayed.frameUrl)===expectedId;
          if (!visibleExact) {
            const key=`open:${provider}:${state.recommendationKey}`;
            if (!framesTouched.has(key) && Date.now()-started>2200 && await tryPlaybackControl(page.locator(`#${toggleNames[provider]}`))) {
              framesTouched.set(key,true); interactions.push(key);
            }
            continue;
          }
          const frame=await getFrame(page,provider,expectedId);
          if(!frame) continue;
          const observed=await sampleFrame(frame);
          const challenge=/client challenge|captcha|access denied|verify (?:you|your browser)|checking your browser|attention required/i.test(`${observed.title} ${observed.body}`);
          const rejected=/did not provide a valid|não forneceu uma URL válid|no proporcionaste una url válida|track (?:is not available|has been removed)|no longer available|video unavailable/i.test(observed.body);
          embedDiagnostics[provider]={frameUrl:frame.url(),title:observed.title,body:observed.body,controls:observed.controls,media:observed.media,challenge,rejected,youtubeVideoId:observed.youtubeVideoId,youtubeAdvertisement:observed.youtubeAdvertisement};
          if(challenge||rejected||observed.youtubeAdvertisement) {
            for(const key of framesTouched.keys()) if(String(key).startsWith(`evidence:${provider}:${expectedId}:`)) framesTouched.delete(key);
            continue;
          }
          const exactPlayerContent=provider!=='youtube'||observed.youtubeVideoId===expectedId;
          if(!exactPlayerContent) {
            for(const key of framesTouched.keys()) if(String(key).startsWith(`evidence:${provider}:${expectedId}:`)) framesTouched.delete(key);
            continue;
          }
          const played=observed.media.find(sample=>{
            if(!sample.src||sample.paused||sample.muted||sample.volume<=0||provider==='youtube'&&sample.connected===false) return false;
            if(provider==='bandcamp') {
              const streamId=bandcampStreamId(sample.src)||(!/^https:\/\//.test(sample.src)?bandcampStreamId(observed.stream):null);
              embedDiagnostics[provider].streamRecordingId=streamId;
              if(streamId!==expectedId) return false;
            }
            const key=`evidence:${provider}:${expectedId}:${sample.src}`;
            let first=framesTouched.get(key);
            if(!first||sample.playedSeconds<first.playedSeconds||sample.time<first.time) {
              first={playedSeconds:sample.playedSeconds,time:sample.time};framesTouched.set(key,first);
            }
            return sample.playedSeconds-first.playedSeconds>=minimumPlayedSeconds;
          });
          if(played && exactPlayerContent && (/^https:\/\//.test(played.src)||observed.stream)) return {...summarize(entry,state,{mode:'official-embed-played-ranges',playedSeconds:played.playedSeconds-framesTouched.get(`evidence:${provider}:${expectedId}:${played.src}`).playedSeconds,
            source:/^https:\/\//.test(played.src)?played.src:observed.stream,mediaSource:played.src,provider,providerRecordingId:expectedId,exact:true,frameUrl:frame.url()}),status:'played',reason:null,interactions,observations};
          if (provider==='soundcloud') {
            const player=await soundcloudSnapshot(page,expectedId);
            if (player) {
              const key=`soundcloud-position:${player.id}`;
              const first=framesTouched.get(key)??player.ms;
              framesTouched.set(key,first);
              if (player.ms-first>=minimumPlayedSeconds*1000&&/^https:\/\//.test(player.source)) return {...summarize(entry,state,{mode:'official-widget-position',playedSeconds:(player.ms-first)/1000,
                source:player.source,provider,providerRecordingId:expectedId,volume:player.volume,exact:true,frameUrl:frame.url()}),status:'played',reason:null,interactions,observations};
            }
          }
          const key=`play:${provider}:${expectedId}`;
          const previous=framesTouched.get(key)||0;
          if(Date.now()-previous>3000&&await playEmbedded(frame,provider)) {
            framesTouched.set(key,Date.now()); interactions.push(key);
          }
        }
        if (media.trackBound&&media.paused&&!media.fallback&&media.ready>=2&&Date.now()-started>2300 && !framesTouched.has('native-play')) {
          const action=await playNativeControl(page);
          if(action) {framesTouched.set('native-play',true); interactions.push(action);}
        }
      }
      if (state.recovery&&!state.busy&&(!exact||!state.route)&&Date.now()-started>2400) break;
      const expectedProviders=routeNames().filter(provider=>providerEvidence(provider,state.expected[provider]));
      if (!state.busy&&!state.native.owned&&expectedProviders.length&&expectedProviders.every(provider=>embedDiagnostics[provider]?.challenge||embedDiagnostics[provider]?.rejected)&&Date.now()-started>6500) break;
      await delay(260);
    }
    const reason=!sawExpected?(state?.recovery?'no_exact_playable_recommendation':'no_exact_recommendation'):
      state?.actualStyle!==entry.style?'exact_recommendation_was_cleared_or_changed':
      Object.values(embedDiagnostics).some(evidence=>evidence.challenge)?'provider_challenge':
      Object.values(embedDiagnostics).some(evidence=>evidence.rejected)?'provider_rejected_recording':
      !state?.route?'exact_result_without_playback_route':state.native.fallback?'different_recording_fallback':'exact_result_audio_did_not_advance';
    return {...summarize(entry,state),status:'failed',reason,interactions,observations,diagnostic:state,lastExact,embedDiagnostics};
  } catch(error) {
    state=await snapshot(page).catch(()=>state);
    return {...summarize(entry,state),status:'failed',reason:'browser_interaction_error',error:clean(error.message),interactions,observations,diagnostic:state,lastExact,embedDiagnostics};
  } finally {page.__qaStyle=null;}
}

async function worker(browser,plan,workerId,indexRef,attempts) {
  while(indexRef.current<plan.length) {
    const start=indexRef.current;
    indexRef.current+=batchSize;
    const work=plan.slice(start,start+batchSize);
    const priorAttemptCounts=new Map(work.map(entry=>[entry.style,attempts.get(entry.style)?.length||0]));
    let session;
    try {
      session=await newPage(browser,'pt');
      session.page.__qaWorker=workerId;
      for(const entry of work) {
        const startedAt=Date.now();
        const previousCount=attempts.get(entry.style)?.length||0;
        const caseResult={...await runStyle(session.page,entry),attemptNumber:previousCount+1,phase:previousCount?'retry':'run-first-pass',startedAt:new Date(startedAt).toISOString(),elapsedMs:Date.now()-startedAt};
        const list=attempts.get(entry.style)||[];
        list.push(caseResult); attempts.set(entry.style,list);
        const evidence={...caseResult,attempts:list};
        report.results=report.results.filter(result=>result.style!==entry.style);
        report.results.push(evidence);
        report.failures=report.results.filter(result=>result.status!=='played').map(result=>({style:result.style,reason:result.reason}));
        report.progress={observed:report.results.length,passed:report.results.length-report.failures.length,target:report.expectedStyles.length};
        console.log(`${caseResult.status.toUpperCase()} | ${entry.style} | ${caseResult.provider||caseResult.reason}${caseResult.playback?' '+caseResult.playback.playedSeconds.toFixed(2)+'s':''} | ${report.progress.observed}/${report.progress.target}`);
        await saveReport();
        await delay(120);
      }
    } catch(error) {
      for(const entry of work) {
        if((attempts.get(entry.style)?.length||0)>priorAttemptCounts.get(entry.style)) continue;
        const count=attempts.get(entry.style)?.length||0;
        const fail={...summarize(entry,null),status:'failed',reason:'guest_entry_failed',attemptNumber:count+1,phase:count?'retry':'run-first-pass',error:clean(error.message)};
        const list=attempts.get(entry.style)||[];
        list.push(fail); attempts.set(entry.style,list);
        report.results=report.results.filter(result=>result.style!==entry.style);
        report.results.push({...fail,attempts:list});
      }
      await saveReport();
    } finally {await session?.context.close().catch(()=>{});}
  }
}

async function resumePassed(attempts) {
  if(process.env.SONIC_AUDIO_RESUME!=='true') return;
  const previous=await readFile(reportPath,'utf8').then(JSON.parse).catch(()=>null);
  if (!previous || previous.schemaVersion!==2 || previous.harnessHash!==report.harnessHash || previous.requestPolicy?.identityHash!==report.requestPolicy.identityHash || previous.minimumPlayedSeconds!==minimumPlayedSeconds || previous.engine!==report.engine || previous.readOnlyLookups!==allowLookups || previous.origin!==origin || previous.sha!==sha || previous.build!==build || previous.deployment!==deployment ||
      Object.entries(report.sourceHashes).some(([file,value])=>previous.sourceHashes?.[file]!==value)) return;
  for(const item of previous.results||[]) if(report.expectedStyles.includes(item.style)) {
    if(item.status==='played'&&item.playedSeconds<minimumPlayedSeconds) continue;
    report.results.push(item);
    if(item.status==='played') report.resumedProofs+=1;
    attempts.set(item.style,item.attempts||[item]);
  }
}

const { chromium, devices, webkit } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const engine=webkitRun?webkit:chromium;
const device=webkitRun?devices['iPhone 13']:{viewport:{width:1340,height:870}};
try {
  await verifyAssets();
  assertStyleCatalogContract(manifestStyles,'The committed manifest must preserve every legacy style and configured web genre');
  if(mode==='preview') assert.match(deployment||'',/^dpl_[A-Za-z0-9]+$/,'Identify the protected Vercel deployment from its receipt');
  const browser=await engine.launch(webkitRun?{headless:true}:chromiumOptions);
  try {
    const initial=await newPage(browser,'pt');
    let plan;
    try {
      const styles=await getPlan(initial.page);
      assert.deepEqual(styles.selector,manifestStyles,'The visible app selector and exact manifest agree');
      assert.deepEqual(styles.out.map(item=>item.style).sort(),manifestStyles,'One real direct shortcut for every manifest style');
      plan=styles.out;
    } finally {await initial.context.close();}
    if(styleSelection) {
      assert.ok(styleSelection.every(style=>manifestStyles.includes(style)),'Selected styles must exist in the catalog');
      plan=styleSelection.map(style=>plan.find(entry=>entry.style===style));
    }
    report.expectedStyles=plan.map(entry=>entry.style);
    report.engine=webkitRun?'webkit':'chromium';
    report.configuration={workers:contextRate,batchSize,caseMs:timeout,newAttemptRounds:maxAttempts};
    const attempts=new Map();
    await resumePassed(attempts);
    await saveReport();
    const localeWork=[];
    for(const language of Object.keys(languageChecks)) {try {await verifyLanguage(browser,language);localeWork.push({status:'fulfilled'});}catch(reason){localeWork.push({status:'rejected',reason});}}
    let pending=plan.filter(entry=>!report.results.some(result=>result.style===entry.style&&result.status==='played'));
    for(let iteration=0;iteration<maxAttempts&&pending.length;iteration+=1) {
      const next={current:0,iteration};
      await Promise.all(Array.from({length:Math.min(contextRate,pending.length)},(_,index)=>worker(browser,pending,index,next,attempts)));
      pending=plan.filter(entry=>!report.results.some(result=>result.style===entry.style&&result.status==='played'));
    }
    await Promise.allSettled([...pendingResponseDiagnostics]);
    await verifyAssets({ final:true });
    for(const result of localeWork) if(result.status==='rejected') report.pageErrors.push({style:null,message:clean(result.reason.message)});
    report.results.sort((a,b)=>a.style.localeCompare(b.style));
    report.failures=report.results.filter(result=>result.status!=='played').map(result=>({style:result.style,reason:result.reason}));
    const firstResults=report.results.map(result=>result.attempts?.[0]||result);
    report.firstPass={observed:firstResults.length,played:firstResults.filter(result=>result.status==='played').length,failures:firstResults.filter(result=>result.status!=='played').map(result=>({style:result.style,reason:result.reason}))};
    report.complete=report.results.length===report.expectedStyles.length;
    report.allRequestedPassed=report.complete&&report.failures.length===0&&report.pageErrors.length===0&&report.assetErrors.length===0&&Object.keys(report.languages).length===3;
    report.passed=report.allRequestedPassed&&isCompleteStyleSelection(report.expectedStyles,manifestStyles);
    const decodedImage=result=>result.cover?.complete&&!result.cover.hidden&&result.cover.naturalWidth>0&&result.cover.naturalHeight>0;
    report.coverDiagnostics={decodedCovers:report.results.filter(result=>decodedImage(result)&&result.cover.artworkKind==='cover').length,decodedArtistImages:report.results.filter(result=>decodedImage(result)&&result.cover.artworkKind==='artist').length,observed:report.results.length,samples:report.results.map(result=>({style:result.style,recordingId:result.recordingId,cover:result.cover}))};
    console.log(`DONE | ${report.results.length-report.failures.length}/${report.expectedStyles.length} actual playback | ${report.failures.length} failures | ${report.pageErrors.length} page errors`);
    if(!report.allRequestedPassed) process.exitCode=1;
  } finally {await browser.close();}
} catch(error) {
  report.error=clean(error.stack||error.message);
  console.error(report.error);
  process.exitCode=1;
} finally {report.finishedAt=new Date().toISOString();await saveReport();}
